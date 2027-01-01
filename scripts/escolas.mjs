// Dados e clientes HTTP do ensaio. Só funciona na instância efêmera criada no mesmo processo.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

export const password = randomBytes(12).toString('hex');
export const email = 'horizonte@example.test';
export function memory() {
  assert.equal(process.env.URNA_MEMORY, '1');
  assert.equal(process.env.URNA_DATABASE_URL, '');
  assert.ok(globalThis.urnaDb);
  return globalThis.urnaDb;
}

export function client() {
  const cookies = new Map();
  const origin = process.env.ORIGIN;
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  async function call(path, body, expected = 200, extra = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    const form = body instanceof URLSearchParams;
    const headers = {
      origin,
      accept: 'text/html',
      cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '),
      ...extra,
    };
    if (body && !form) headers['content-type'] = 'application/json';
    const res = await fetch(url, {
      headers,
      method: body ? 'POST' : 'GET',
      body: form ? body : JSON.stringify(body),
      redirect: 'manual',
      signal: AbortSignal.timeout(30000),
    });
    for (const header of res.headers.getSetCookie()) {
      const raw = header.split(';')[0],
        pos = raw.indexOf('=');
      cookies.set(raw.slice(0, pos), decodeURIComponent(raw.slice(pos + 1)));
    }
    assert.equal(
      res.status,
      expected,
      (body ? 'POST ' : 'GET ') + url.pathname + ' retornou ' + res.status + ' em vez de ' + expected,
    );
    const text = await res.text();
    if (expected === 303) return res.headers.get('location');
    return res.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text;
  }
  return {
    call,
    cookies,
    form: (path, fields, status) => call(path, new URLSearchParams(fields), status),
  };
}

async function register(email) {
  const user = client();
  await user.form('/', { mode: 'create', email, password }, 303);
  return user;
}

export async function makeSchool(primary, measure) {
  const title = primary ? 'Escola Horizonte' : 'Escola Mar Azul';
  const owner = await register(primary ? email : 'mar@example.test');
  const update = '/painel?/update';
  await owner.form(update, { action: 'school', name: title });
  const school = owner.cookies.get('school');
  assert.ok(school);
  const path = await owner.form(update, { action: 'draft', school }, 303);
  const election = path.split('/').at(-1);
  const actions = path + '/votacao/dados',
    roster = '/painel/' + school + '/estudantes';
  const version = (await owner.call(roster)).match(/[a-f0-9]{64}/)?.[0];
  const size = primary ? 800 : 20;
  const rows = Array.from({ length: size }, (_, i) => ({
    name: 'Estudante ' + String(i + 1).padStart(3, '0'),
    registration: 'RA' + String(i + 1).padStart(5, '0'),
    line: i + 2,
    call_no: String((i % 32) + 1),
    classroom: 6 + Math.floor(i / 224) + 'º ' + String.fromCharCode(65 + (Math.floor(i / 32) % 7)),
  }));
  const list = await owner.call(roster + '/cadastro', {
    version,
    action: { type: 'import', mode: 'partial', deactivate: 0, rows },
  });
  assert.equal(list.students.length, size);
  const names = primary ? ['Voz Ativa', 'Nova Geração'] : ['Onda Jovem', 'Ponto de Encontro'];
  let revision = 1;
  for (const [i, name] of names.entries()) {
    const d = await owner.call(path + '/ajustes', {
      revision,
      action: { type: 'slate', name, number: 10 + 10 * i, approved: true, avatar: 'icon:' + i },
    });
    revision = d.revision;
  }
  const current = () => owner.call(actions);
  const command = (action, status) => owner.call(actions, action, status);
  const devices = Array.from({ length: primary ? 2 : 1 }, () => client());
  const state = (device) => device.call('/urna/estado', {});
  for (const device of devices) {
    const pending = await state(device);
    assert.equal(pending.state, 'new');
    await command({ action: 'pair', label: '', code: pending.code });
    assert.equal((await state(device)).election, election);
  }
  const ready = await current();
  const live = await command({
    action: 'open',
    revision: ready.revision,
    version: ready.ready.version,
  });
  assert.deepEqual(live.totals, { received: 0, eligible: size, present: 0 });
  const round = live.round;
  const sessions = [owner];
  if (primary) {
    const second = client();
    await second.form('/', { mode: 'login', email, password }, 303);
    const sameSchool = await second.call(actions);
    assert.equal(sameSchool.school, school);
    assert.deepEqual(sameSchool.totals, live.totals);
    sessions.push(second);
  }
  const roll = actions + '?chamada=' + round;
  const { rows: attendance } = await owner.call(roll);
  assert.equal(attendance.length, size);
  const mark = async (i, session = sessions[i % sessions.length]) => {
    const row = attendance[i];
    const response = await session.form(path + '/presencas', {
      round,
      id: row.id,
      revision: String(row.revision),
      present: 'true',
    });
    assert.equal(response.present, true);
  };
  function vote(device, cmd, expected = 200, headers) {
    return device.call('/urna/voto', { school, election, round, command: cmd }, expected, headers);
  }
  const start = async (device) => {
    const reply = await measure(primary ? 'iniciar' : null, () => vote(device, { action: 'start' }));
    assert.ok(reply.session);
    assert.deepEqual(
      reply.choices.map((c) => c.label),
      ['10 · ' + names[0], '20 · ' + names[1], 'Branco', 'Nulo'],
    );
    assert.ok(!JSON.stringify(reply).includes('Estudante '));
    return reply;
  };
  const control = async (action) => command({ action, round, revision: (await current()).revision });
  const close = async (expected) => {
    const closed = await control('close');
    assert.equal(closed.phase, 'closed');
    assert.deepEqual(
      closed.tally.scores.map((s) => s.votes),
      expected,
    );
    assert.equal(closed.tally.received, size);
    assert.equal(closed.tally.present, size);
    const op = { action: 'settle', operation: 'finish', round, present: size, selected: [] };
    const done = await command(op);
    assert.equal(done.phase, 'archived');
    const winner = closed.tally.scores[expected[0] > expected[1] ? 0 : 1].slate;
    assert.ok(winner);
    assert.equal(done.reports[0].winner, winner);
    assert.deepEqual((await command(op)).reports, done.reports);
    for (const device of devices) assert.equal((await state(device)).state, 'blocked');
    for (const session of sessions) await session.call(roll, undefined, 403);
    return closed.tally.scores.map((s) => s.votes);
  };
  return {
    school,
    election,
    round,
    path,
    actions,
    owner,
    devices,
    sessions,
    attendance,
    mark,
    state,
    vote,
    start,
    control,
    command,
    current,
    close,
    size,
  };
}
