import { reportRounds, rollForReport, confirmedResult } from './reports';
import { resultPdf } from './resultPdf';
import { PDFDocument } from 'pdf-lib';
import { expect, it, afterAll, beforeAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { asUser, embedded, type Database } from './db';
import { station, operate, attendance, markAttendance, terminalState, makeKey } from './polling';
import { changePreparation } from './preparation';
import { vote } from './vote';
import type { Station, Control } from '../polling';
import type { Resolution } from '../results';
let db: Database;
beforeAll(async () => {
  db = process.env.URNA_TEST_PG_BIN
    ? await (await import('../../../tests/postgres')).freshPostgres(process.env.URNA_TEST_PG_BIN)
    : await embedded();
}, 30000);
afterAll(async () => db?.close());
const account = () => ({ id: randomUUID(), email: randomUUID() + '@example.test' });
const owner = account();
const get = (s: Station, me = owner) => asUser(me, (q) => station(q, s.school, s.id), db);
const op = (s: Station, c: Control, me = owner) => asUser(me, (q) => operate(q, s.school, s.id, c), db);
const settle = (s: Station, operation: Resolution, selected: string[] = [], me = owner) =>
  op(
    s,
    { action: 'settle', round: s.round!, present: s.totals?.present ?? 0, operation, selected },
    me,
  );
async function prepare(
  options: { simple?: boolean; schoolRule?: boolean; count?: number; approval?: boolean } = {},
) {
  const school = (
    await asUser(owner, (q) => q<{ id: string }>("select create_school('Alfa') id"), db)
  )[0].id;
  const id = randomUUID();
  await db.transaction(async (q) => {
    await q(
      "insert into urna.students(school_id,name,classroom) select $1,'Aluno '||i,'8º B' from generate_series(1,310) i",
      [school],
    );
    await q("insert into urna.elections(school_id,id,title) values($1,$2,'Grêmio')", [school, id]);
  });
  const change = (revision: number, action: unknown) =>
    asUser(owner, (q) => changePreparation(q, school, id, { revision, action }), db);
  let d = await change(1, {
    type: 'rules',
    rules: {
      victory: options.simple ? 'simple' : 'absolute',
      tie: options.schoolRule ? 'school' : 'vote',
      single: options.approval ? 'approval' : 'direct',
    },
  });
  for (let i = 1; i <= (options.count ?? 3); i++)
    d = await change(d.revision, {
      type: 'slate',
      name: 'Chapa ' + i,
      number: i,
      approved: true,
      avatar: 'icon:' + i,
    });
  const key = makeKey(),
    device = await terminalState(db, key);
  if (device.state !== 'new') throw Error();
  const paired = await op(d.station, { action: 'pair', label: '', code: device.code });
  const live = await op(paired, {
    action: 'open',
    revision: d.revision,
    version: paired.ready!.version,
  });
  const ballot = await vote(db, { school, election: id, round: live.round! }, key, { action: 'start' });
  if (!('session' in ballot)) throw Error();
  expect(ballot.choices[0].avatar).toBe('icon:1');
  return { live, key, ids: d.slates.map((s) => s.id) };
}
async function close(s: Station, counts: number[], difference = 0) {
  const total = counts.reduce((a, b) => a + b, 0);
  await db.transaction(async (q) => {
    const choices = await q<{ id: string }>(
      'select id from urna.round_choices where round_id=$1 order by position',
      [s.round],
    );
    expect(choices).toHaveLength(counts.length);
    for (let i = 0; i < counts.length; i++)
      await q(
        'insert into urna.ballots(round_id,choice_id) select $1,$2 from generate_series(1,$3::int)',
        [s.round, choices[i].id, counts[i]],
      );
    await q('update urna.voting_rounds set received=$2 where id=$1', [s.round, total]);
    await q(
      'update urna.attendance set present=true where id in (select id from urna.attendance where round_id=$1 limit $2)',
      [s.round, total - difference],
    );
  });
  return op(s, { action: 'close', round: s.round!, revision: s.revision });
}
it('preserva a segunda vaga, restringe o desempate, zera a chamada e reutiliza a autorização', async () => {
  const { live, key, ids } = await prepare();
  const a = await close(live, [40, 30, 30, 3, 2]);
  expect(a.tally?.plan).toMatchObject({ kind: 'tie', qualify: true, reserved: [ids[0]] });
  expect(a.tally?.valid).toBe(100);
  await expect(settle(a, 'confirm')).rejects.toMatchObject({ status: 409 });
  const previous = (await asUser(owner, (q) => attendance(q, a.school, a.id, a.round!), db))[0];
  await db.transaction((q) =>
    q('update urna.students set active=false where school_id=$1', [a.school]),
  );
  const b = await settle(a, 'advance');
  expect(b).toMatchObject({
    mode: 'qualifier',
    number: 2,
    totals: { present: 0, eligible: 310, received: 0 },
  });
  expect(b.scores?.map((s) => s.label)).toEqual(['02 · Chapa 2', '03 · Chapa 3', 'Branco', 'Nulo']);
  await expect(
    asUser(
      owner,
      (q) =>
        markAttendance(q, a.school, a.id, previous.id, !previous.present, previous.revision, a.round!),
      db,
    ),
  ).rejects.toMatchObject({ status: 403 });
  expect(await terminalState(db, key)).toMatchObject({ state: 'open', round: b.round });
  const tie = await close(b, [50, 50, 0, 0]);
  expect(tie.tally?.plan.kind).toBe('choose');
  await expect(settle(tie, 'advance', [ids[0]])).rejects.toMatchObject({ status: 409 });
  const last = await settle(tie, 'advance', [ids[2]]);
  expect(last.mode).toBe('runoff');
  expect(last.scores?.map((s) => s.label)).toEqual(['01 · Chapa 1', '03 · Chapa 3', 'Branco', 'Nulo']);
  const final = await settle(await close(last, [41, 59, 0, 0]), 'finish');
  expect(final.reports).toHaveLength(3);
  expect(final.reports?.[1].selected).toEqual([ids[2]]);
  expect(final.reports?.[2].winner).toBe(ids[2]);
  await asUser(
    owner,
    async (q) => {
      const turns = await reportRounds(q, a.school, a.id);
      expect(turns.map((r) => r.present)).toEqual([105, 100, 100]);
      const sets = await Promise.all(turns.map((t) => rollForReport(q, a.school, a.id, t)));
      expect(sets.map((set) => set.filter((r) => r.present).length)).toEqual([105, 100, 100]);
      expect(Object.keys(sets[0][0]).sort()).toEqual([
        'call_no',
        'classroom',
        'name',
        'present',
        'registration',
      ]);
      const other = await q('select * from historical_roll($1,$2,$3)', [
        a.school,
        randomUUID(),
        turns[0].id,
      ]);
      expect(other).toEqual([]);
    },
    db,
  );
  const outsider = account();
  expect(
    await asUser(
      outsider,
      (q) => q('select * from historical_roll($1,$2,$3)', [a.school, a.id, a.round]),
      db,
    ),
  ).toEqual([]);
  expect(
    await asUser(outsider, (q) => q('select * from report_index($1,$2)', [a.school, a.id]), db),
  ).toEqual([]);
  const report = await asUser(owner, (q) => confirmedResult(q, a.school, a.id), db);
  const pdf = await PDFDocument.load(await resultPdf(report));
  expect(pdf.getPageCount()).toBe(3);
  expect((await terminalState(db, key)).state).toBe('blocked');
});
it('distingue maioria simples e absoluta e mantém o resultado ao arquivar depois', async () => {
  const { live, ids, key } = await prepare({ simple: true });
  const otherAdmin = account();
  const a = await close(live, [40, 35, 25, 0, 0]);
  expect(a.tally?.plan.winner).toBe(ids[0]);
  await expect(get(a, otherAdmin)).rejects.toMatchObject({ status: 403 });
  await expect(settle(a, 'finish', [], otherAdmin)).rejects.toMatchObject({ status: 403 });
  await expect(settle(a, 'confirm', [], otherAdmin)).rejects.toMatchObject({ status: 403 });
  const [confirmed, retry] = await Promise.all([settle(a, 'confirm'), settle(a, 'confirm')]);
  expect(confirmed.reports).toHaveLength(1);
  expect(retry.reports).toEqual(confirmed.reports);
  await expect(settle(confirmed, 'archive', [], otherAdmin)).rejects.toMatchObject({ status: 403 });
  expect((await terminalState(db, key)).state).toBe('closed');
  await expect(asUser(owner, (q) => attendance(q, a.school, a.id, a.round!), db)).rejects.toMatchObject(
    { status: 403 },
  );
  await settle(confirmed, 'archive');
  await expect(get(a, otherAdmin)).rejects.toMatchObject({ status: 403 });
  expect((await get(a)).reports).toEqual(confirmed.reports);
  expect((await terminalState(db, key)).state).toBe('blocked');
  const { live: other } = await prepare();
  const run = await close(other, [40, 35, 25, 0, 0]);
  expect(run.tally?.plan.kind).toBe('runoff');
  const prepared = await settle(run, 'prepare');
  expect(prepared.waiting).toBe(true);
  await expect(settle(prepared, 'launch', [], otherAdmin)).rejects.toMatchObject({ status: 403 });
  const next = await settle(prepared, 'launch');
  expect(next.mode).toBe('runoff');
});
it('só aceita a decisão da escola entre empatadas, sem alterar as cédulas', async () => {
  const { live, ids } = await prepare({ simple: true, schoolRule: true });
  const a = await close(live, [40, 40, 20, 0, 0]);
  await expect(settle(a, 'finish', [ids[2]])).rejects.toMatchObject({ status: 409 });
  const r = await settle(a, 'finish', [ids[1]]);
  expect(r.reports?.[0]).toMatchObject({ winner: ids[1], outcome: 'external' });
  expect(r.reports?.[0].scores?.map((s) => s.votes)).toEqual([40, 40, 20, 0, 0]);
  expect((await settle(a, 'finish', [ids[1]])).reports).toEqual(r.reports);
});
it('bloqueia divergência, aceita conferência ou arquivo inconclusivo', async () => {
  const { live } = await prepare();
  const a = await close(live, [200, 50, 50, 0, 0], 1);
  expect(a.tally?.plan.kind).toBe('mismatch');
  expect(a.tally?.scores).toBeUndefined();
  await expect(settle(a, 'finish')).rejects.toMatchObject({ status: 409 });
  const row = (await asUser(owner, (q) => attendance(q, a.school, a.id, a.round!), db)).find(
    (x) => !x.present,
  )!;
  await asUser(
    owner,
    (q) => markAttendance(q, a.school, a.id, row.id, true, row.revision, a.round!),
    db,
  );
  await expect(settle(a, 'inconclusive')).rejects.toMatchObject({ status: 409 });
  expect((await get(a)).tally?.plan.kind).toBe('winner');
  await asUser(
    owner,
    (q) => markAttendance(q, a.school, a.id, row.id, false, row.revision + 1, a.round!),
    db,
  );
  const archived = await settle(a, 'inconclusive');
  expect(archived.reports?.[0]).toMatchObject({ outcome: 'mismatch', present: 299, received: 300 });
  expect(archived.reports?.[0].winner).toBeUndefined();
  await expect(asUser(owner, (q) => confirmedResult(q, a.school, a.id), db)).rejects.toMatchObject({
    status: 409,
  });
});
it('trata branco, nulo, aprovação e rejeição, sem repetir uma rejeição', async () => {
  const direct = await prepare({ count: 1 });
  const chosen = await close(direct.live, [1, 1, 1]);
  expect(chosen.tally).toMatchObject({ valid: 1, received: 3, plan: { winner: direct.ids[0] } });
  const { live } = await prepare({ count: 1, approval: true });
  const empty = await close(live, [0, 0, 60, 40]);
  expect(empty.tally?.plan.kind).toBe('empty');
  const equal = await close(await settle(empty, 'advance'), [50, 50, 0, 0]);
  expect(equal.tally?.plan.kind).toBe('equal');
  const rejected = await close(await settle(equal, 'advance'), [40, 60, 0, 0]);
  await expect(settle(rejected, 'advance')).rejects.toMatchObject({ status: 409 });
  const end = await settle(rejected, 'finish');
  expect(end.reports?.map((r) => r.outcome)).toEqual(['repeat', 'repeat', 'rejected']);
  expect(end.reports?.[2].winner).toBeUndefined();
});
it('avança duas líderes e restringe a decisão externa ao empate persistente na final', async () => {
  const { live, ids } = await prepare();
  const initial = await close(live, [40, 40, 20, 0, 0]);
  expect(initial.tally?.plan.kind).toBe('runoff');
  const runoff = await settle(initial, 'advance');
  expect(runoff.scores?.map((c) => c.label)).toEqual([
    '01 · Chapa 1',
    '02 · Chapa 2',
    'Branco',
    'Nulo',
  ]);
  const tied = await close(runoff, [50, 50, 0, 0]);
  const decider = await settle(tied, 'advance');
  expect(decider.mode).toBe('decider');
  const again = await close(decider, [26, 26, 1, 2]);
  await expect(settle(again, 'advance')).rejects.toMatchObject({ status: 409 });
  await expect(settle(again, 'confirm', [ids[2]])).rejects.toMatchObject({ status: 409 });
  const receipt = await settle(again, 'finish', [ids[0]]);
  expect(receipt.phase).toBe('archived');
  expect((await get(again)).reports?.at(-1)).toMatchObject({
    winner: ids[0],
    outcome: 'external',
    received: 55,
    valid: 52,
  });
});
it('resolve a igualdade tripla por duas vagas distintas e permite encerrar sem votos válidos', async () => {
  const { live, ids } = await prepare({ schoolRule: true });
  const triple = await close(live, [10, 10, 10, 1, 1]);
  expect(triple.tally?.plan).toMatchObject({ kind: 'choose', slots: 2 });
  await expect(settle(triple, 'advance', [ids[0], ids[0]])).rejects.toMatchObject({ status: 409 });
  const next = await settle(triple, 'advance', [ids[1], ids[2]]);
  expect(next.scores?.map((c) => c.label)).toEqual(['02 · Chapa 2', '03 · Chapa 3', 'Branco', 'Nulo']);
  const result = await settle(await close(next, [0, 0, 2, 3]), 'finish');
  expect(result.reports?.at(-1)).toMatchObject({ outcome: 'empty', valid: 0, received: 5 });
  expect(result.reports?.at(-1)?.winner).toBeUndefined();
});
