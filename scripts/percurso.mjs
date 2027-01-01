import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { memory } from './escolas.mjs';
import { indexRoll } from '../src/lib/students.ts';
import { terminalPollMs } from '../src/lib/availability.ts';

// Uma volta de cada vez, com as duas filas independentes. Nada é gravado diretamente em cédulas.
const recorded = { recorded: true };
async function releaseForLoad(school) {
  const db = await memory();
  assert.ok(db.snapshot);
  await db.transaction((q) =>
    q(
      'update urna.voting_devices set ready_at=clock_timestamp() where school_id=$1 and election_id=$2',
      [school.school, school.election],
    ),
  );
}
async function cast(school, index, measure) {
  const device = school.devices[index % school.devices.length];
  if (school.size === 800 && index >= 2 && index < 40 && index % 2 === 0) {
    const discarded = await school.start(device);
    const cmd = { action: 'cast', session: discarded.session, choice: discarded.choices[0].id };
    await assert.rejects(school.vote(device, cmd, 200, { 'x-ensaio': 'antes' }), {
      name: 'TypeError',
      message: 'fetch failed',
    });
    await measure('reconectar', async () => {
      for (const action of ['status', 'cancel'])
        assert.deepEqual(await school.vote(device, { action, session: discarded.session }), {
          recorded: false,
        });
    });
  }
  const { session, choices } = await school.start(device);
  const choice = [0, 1, 0, 0, 2, 0, 3, 1, 0, 0][index % 10];
  const target = school.size === 800 || choice > 1 ? choice : 1 - choice;
  const cmd = { action: 'cast', session, choice: choices[target].id };
  if (school.size === 800 && index >= 2 && index < 40 && index % 2 === 0) {
    await assert.rejects(school.vote(device, cmd, 200, { 'x-ensaio': 'depois' }), {
      name: 'TypeError',
      message: 'fetch failed',
    });
    assert.deepEqual(
      await measure('reconectar', () => school.vote(device, { action: 'status', session })),
      recorded,
    );
  } else if (school.size === 800 && index <= 39 && index % 2 === 1) {
    assert.deepEqual(
      await measure('atraso', () => school.vote(device, cmd, 200, { 'x-ensaio': 'lento' })),
      recorded,
    );
  } else {
    assert.deepEqual(
      await measure(school.size === 800 ? 'confirmar' : null, () => school.vote(device, cmd)),
      recorded,
    );
  }
  await school.mark(index);
}

async function network(school, measure) {
  const [one, two] = school.devices;
  const first = await school.start(one);
  const dropped = { action: 'cast', session: first.session, choice: first.choices[0].id };
  const lost = async (command, when) => {
    await assert.rejects(
      school.vote(one, command, 200, { 'x-ensaio': when }),
      (err) => err instanceof TypeError && err.message.includes('fetch failed'),
    );
  };
  await lost(dropped, 'antes');
  await measure('reconectar', async () => {
    for (const action of ['status', 'cancel'])
      assert.deepEqual(await school.vote(one, { action, session: first.session }), { recorded: false });
  });
  // A tentativa antiga não pode ser gravada depois do cancelamento.
  assert.equal((await school.vote(one, dropped, 409)).error, 'expired');
  assert.equal((await school.current()).totals.received, 0);
  const fresh = await school.start(one);
  const command = { ...dropped, session: fresh.session, choice: fresh.choices[0].id };
  await school.vote(two, command, 403);
  const sentAt = performance.now();
  await lost(command, 'depois');
  const status = { action: 'status', session: fresh.session };
  await measure('reconectar', async () => assert.deepEqual(await school.vote(one, status), recorded));
  assert.equal((await school.vote(one, { action: 'start' }, 409)).error, 'interval');
  await Promise.all([school.mark(0), school.mark(0, school.sessions[1])]);
  await cast(school, 1, measure);
  for (let i = 0; i < 20; i++) {
    assert.deepEqual(
      await measure('reenvio', () => school.vote(one, { ...command, choice: fresh.choices[i % 4].id })),
      recorded,
    );
    assert.deepEqual(await measure('consultar', () => school.vote(one, status)), recorded);
  }
  assert.deepEqual((await school.current()).totals, { received: 2, present: 2, eligible: 800 });
  await delay(Math.max(0, sentAt + 8030 - performance.now()));
  const next = await school.start(one);
  assert.notEqual(next.session, fresh.session);
  const elapsed = performance.now() - sentAt;
  assert.ok(elapsed >= 8000);
  return { session: fresh.session, elapsed };
}

async function pauses(a, b, measure) {
  // Dois relógios de consulta independentes, defasados em meio ciclo.
  const epoch = performance.now();
  for (let i = 0; i < 12; i++) {
    const stale = await a.start(a.devices[0]);
    const next = epoch + (i + 1) * terminalPollMs + (((i * 7) % 12) * terminalPollMs) / 12;
    await delay(Math.max(0, next - performance.now()));
    const revision = (await a.current()).revision;
    const begin = performance.now();
    const update = a.command({ action: 'pause', round: a.round, revision });
    await Promise.all([
      update,
      ...a.devices.map((device, index) =>
        measure('pausa', async () => {
          for (let n = 0; n < 4; n++) {
            const shift = epoch + (index * terminalPollMs) / 2;
            const due =
              shift + (Math.floor((performance.now() - shift) / terminalPollMs) + 1) * terminalPollMs;
            await delay(Math.max(0, due - performance.now()));
            const info = await a.state(device);
            if (info.state === 'paused') return;
          }
          throw Error('Pausa não propagada após quatro consultas');
        }),
      ),
    ]);
    assert.ok(performance.now() - begin < terminalPollMs * 5);
    const oldVote = { action: 'cast', choice: stale.choices[0].id, session: stale.session };
    assert.equal((await a.vote(a.devices[0], oldVote, 409)).error, 'paused');
    assert.equal((await b.state(b.devices[0])).state, 'open');
    await releaseForLoad(b);
    await cast(b, i, measure);
    assert.equal((await a.control('resume')).phase, 'open');
    assert.equal((await a.vote(a.devices[0], oldVote, 409)).error, 'expired');
  }
}

export async function exercise(a, b, measure, restore) {
  const search = indexRoll(a.attendance);
  for (let i = 0; i < 250; i++) {
    const name = a.attendance[(i * 137) % 800].registration;
    const result = await measure('busca', () => search(name));
    assert.equal(result.length, 1);
    assert.equal(result[0].registration, name);
  }
  for (let i = 0; i < 24; i++) {
    const device = a.devices[i % 2];
    const data = await measure('abertura', async () => {
      const html = await device.call('/urna');
      assert.ok(!html.includes('RA00001') && !html.includes('Estudante 001'));
      return a.state(device);
    });
    assert.equal(data.state, 'open');
    assert.equal(data.election, a.election);
    assert.ok(!JSON.stringify(data).includes('Estudante 001'));
  }
  await b.vote(a.devices[0], { action: 'start' }, 403);
  await a.vote(b.devices[0], { action: 'start' }, 403);
  await a.sessions[0].call(b.actions, undefined, 403);
  await b.owner.call(a.actions, undefined, 403);
  console.log('Duas escolas abertas. Conferindo perda de conexão, reenvios e intervalo real.');
  const { session, elapsed } = await network(a, measure);
  console.log('Medindo pausa e retomada em duas urnas.');
  await pauses(a, b, measure);
  for (let i = 12; i < 20; i++) {
    await releaseForLoad(b);
    await cast(b, i, measure);
  }
  const small = await b.close([4, 12, 2, 2]);
  assert.equal((await a.current()).totals.received, 2);
  let restauracao;
  for (let i = 2; i < 800; i += 2) {
    await releaseForLoad(a);
    await Promise.all([cast(a, i, measure), cast(a, i + 1, measure)]);
    if ((i + 2) % 100 === 0) console.log(i + 2 + ' de 800 cédulas e presenças processadas.');
    if (i === 398) {
      await a.control('pause');
      restauracao = await restore(a, session);
      assert.deepEqual((await a.current()).totals, { eligible: 800, received: 400, present: 400 });
      assert.equal((await a.control('resume')).phase, 'open');
    }
  }
  assert.equal((await a.vote(a.devices[0], { action: 'start' }, 409)).error, 'full');
  assert.deepEqual(await a.vote(a.devices[0], { action: 'status', session }), recorded);
  const big = await a.close([480, 160, 80, 80]);
  const final = await (
    await memory()
  ).transaction((q) =>
    q(`
 select r.eligible, r.received, (select count(*)::int from urna.ballots b where b.round_id=r.id) ballots,
 (select count(*)::int from urna.voting_sessions s where s.round_id=r.id and s.state='recorded') sessions,
 (select count(*)::int from urna.attendance a where a.round_id=r.id and present) present
 from urna.voting_rounds r order by r.eligible desc`),
  );
  assert.deepEqual(
    final,
    [800, 20].map((n) => ({ eligible: n, received: n, ballots: n, sessions: n, present: n })),
  );
  return {
    instalacaoVazia: true,
    contagem: final,
    placar: [big, small],
    pausas: 12,
    consultaMs: terminalPollMs,
    intervaloRealMs: +elapsed.toFixed(1),
    restauracao,
  };
}
