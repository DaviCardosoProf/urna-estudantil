import { it, expect, describe, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { embedded, asUser, type Database } from './db';
import { station, operate, terminalState, makeKey, markAttendance, attendance } from './polling';
import { vote, type Scope } from './vote';
import { changePreparation, preparation } from './preparation';
import { changeRoster, roster } from './roster';
import { change } from './portal';
import type { Station, Control } from '../polling';
const person = () => ({ id: randomUUID(), email: randomUUID() + '@example.test' });
const owner = person();
let db: Database;
beforeAll(async () => {
  db = process.env.URNA_TEST_PG_BIN
    ? await (await import('../../../tests/postgres')).freshPostgres(process.env.URNA_TEST_PG_BIN)
    : await embedded();
});
afterAll(async () => db?.close());
async function create(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return asUser(owner, (q) => change(q, f), db);
}
async function draft(school?: string) {
  if (!school) {
    school = (await create({ action: 'school', name: 'Escola de teste' })).school!;
    const sid = school;
    await asUser(
      owner,
      async (q) =>
        changeRoster(q, sid, {
          version: (await roster(q, sid)).version,
          action: {
            type: 'import',
            mode: 'partial',
            deactivate: 0,
            rows: Array.from({ length: 800 }, (_, i) => ({
              line: i + 2,
              name: 'Estudante ' + i,
              registration: 'RA' + i,
              classroom: i % 2 ? '8º A' : '8º B',
              call_no: '',
            })),
          },
        }),
      db,
    );
  }
  const sid = school;
  const eid = (await create({ school: sid, action: 'draft' })).draft!;
  return asUser(
    owner,
    async (q) =>
      changePreparation(q, sid, eid, {
        revision: 1,
        action: { type: 'slate', number: 17, name: 'União', approved: true },
      }),
    db,
  );
}
const get = (d: Station, me = owner) => asUser(me, (q) => station(q, d.school, d.id), db);
const op = (s: Station, c: Control, me = owner) => asUser(me, (q) => operate(q, s.school, s.id, c), db);
const open = (s: Station) => op(s, { action: 'open', revision: s.revision, version: s.ready!.version });
const ctl = (s: Station, action: 'pause' | 'resume' | 'close') =>
  op(s, { action, revision: s.revision, round: s.round! });
const scope = (s: Station): Scope => ({ school: s.school, election: s.id, round: s.round! });
async function pair(s: Station, label = '') {
  const key = makeKey();
  const pending = await terminalState(db, key);
  if (pending.state !== 'new') throw Error();
  const cmd = { action: 'pair', code: pending.code, label } as const;
  const info = await op(s, cmd);
  return { info, key, cmd };
}
async function begin(s: Station, key: string) {
  const answer = await vote(db, scope(s), key, { action: 'start' });
  if (!('session' in answer)) throw Error(JSON.stringify(answer));
  return answer;
}
describe('votação presencial', () => {
  it('escolhe números livres ao autorizar duas urnas ao mesmo tempo com um nome já reservado', async () => {
    const a = (await draft()).station;
    await pair(a, 'urna 2');
    await Promise.all([pair(a), pair(a)]);
    expect((await get(a)).terminals?.map((d) => d.label).sort()).toEqual([
      'Urna 1',
      'Urna 3',
      'urna 2',
    ]);
  });
  it('vincula uma vez, pausa todas as urnas, invalida a escolha interrompida e bloqueia só uma', async () => {
    const a = (await draft()).station;
    await expect(open(a)).rejects.toMatchObject({ status: 409 });
    expect((await get(a)).phase).toBe('draft');
    const first = await pair(a),
      second = await pair(a);
    await expect(op(a, first.cmd)).rejects.toMatchObject({ status: 409 });
    expect(await terminalState(db, first.key)).toMatchObject({ state: 'draft', election: a.id });
    const live = await open(second.info);
    expect(live.totals).toEqual({ eligible: 800, received: 0, present: 0 });
    const old = await begin(live, first.key);
    expect(old.choices.map((c) => c.label)).toEqual(['17 · União', 'Branco', 'Nulo']);
    const paused = await ctl(live, 'pause');
    expect(await terminalState(db, first.key)).toMatchObject({ state: 'paused' });
    expect(await vote(db, scope(live), second.key, { action: 'start' })).toEqual({ error: 'paused' });
    const resumed = await ctl(paused, 'resume');
    await expect(ctl(live, 'pause')).rejects.toMatchObject({ status: 409 });
    expect(
      await vote(db, scope(live), first.key, {
        action: 'cast',
        session: old.session,
        choice: old.choices[0].id,
      }),
    ).toEqual({ error: 'expired' });
    const device = first.info.terminals![0].id;
    await op(resumed, { action: 'block', device });
    expect(await terminalState(db, first.key)).toEqual({ state: 'blocked' });
    expect(await vote(db, scope(live), first.key, { action: 'start' })).toEqual({ error: 'denied' });
    expect((await begin(live, second.key)).session).toBeTruthy();
    await ctl(resumed, 'close');
    expect(await terminalState(db, second.key)).toMatchObject({ state: 'closed' });
    await db.transaction((q) => q("update urna.elections set phase='archived' where id=$1", [a.id]));
    expect(await terminalState(db, second.key)).toEqual({ state: 'blocked' });
  });
  it('permite escolas paralelas e uma única abertura por escola inclusive durante a pausa', async () => {
    const a = (await pair((await draft()).station)).info,
      b = (await pair((await draft(a.school)).station)).info;
    const race = await Promise.allSettled([open(a), open(b)]);
    expect(race.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const win = race.find((x) => x.status === 'fulfilled')!.value;
    const waiting = a.id === win.id ? b : a;
    await expect(open(waiting)).rejects.toMatchObject({ status: 409 });
    const paused = await ctl(win, 'pause');
    await expect(open(waiting)).rejects.toMatchObject({ status: 409 });
    const other = await pair((await draft()).station);
    expect((await open(other.info)).phase).toBe('open');
    await ctl(paused, 'close');
    expect((await open(waiting)).phase).toBe('open');
  });
  it('preserva a lista filtrada, o cadastro e as regras da abertura com chapa única', async () => {
    let d = await draft();
    const edit = (action: unknown) =>
      asUser(owner, (q) => changePreparation(q, d.school, d.id, { action, revision: d.revision }), db);
    d = await edit({ type: 'rules', rules: { ...d.rules, single: 'approval' } });
    d = await edit({ type: 'classes', classrooms: ['8º A'] });
    const skip = d.students.find((v) => v.classroom === '8º A')!;
    d = await edit({ type: 'exception', student: skip.id, included: false });
    const kiosk = await pair(d.station);
    const changeName = async (name: string) =>
      asUser(
        owner,
        async (q) => {
          const r = await roster(q, d.school);
          const row = r.students.find((v) => v.classroom === '8º A' && v.id !== skip.id)!;
          return changeRoster(q, d.school, {
            version: r.version,
            action: { type: 'save', id: row.id, entry: { ...row, name } },
          });
        },
        db,
      );
    await changeName('Antes da abertura');
    await expect(open(kiosk.info)).rejects.toMatchObject({ status: 409 });
    const live = await open(await get(kiosk.info));
    expect((await begin(live, kiosk.key)).choices.map((c) => c.label)).toEqual([
      'Aprovo',
      'Rejeito',
      'Branco',
      'Nulo',
    ]);
    expect(await terminalState(db, kiosk.key)).toMatchObject({
      question: 'Você aprova a chapa União?',
    });
    await changeName('Depois da abertura');
    const list = await asUser(owner, (q) => attendance(q, d.school, d.id, live.round!), db);
    expect(list).toHaveLength(399);
    expect(list.some((s) => s.name === 'Antes da abertura')).toBe(true);
    expect(list.some((s) => s.name === skip.name || s.name === 'Depois da abertura')).toBe(false);
    await expect(
      edit({ type: 'rules', rules: { ...d.rules, single: 'direct' } }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it('isola parciais, trata a resposta perdida e contabiliza uma só presença mesmo em duas sessões da mesma conta', async () => {
    const a = await pair((await draft()).station);
    const b = await pair(a.info);
    const live = await open(a.info);
    const outside = person();
    const first = await begin(live, a.key),
      other = await begin(live, b.key);
    const cast = { action: 'cast', session: first.session, choice: first.choices[0].id } as const;
    await Promise.all([
      vote(db, scope(live), a.key, cast),
      vote(db, scope(live), b.key, {
        action: 'cast',
        session: other.session,
        choice: other.choices[1].id,
      }),
    ]);
    expect(await vote(db, scope(live), a.key, { action: 'status', session: first.session })).toEqual({
      recorded: true,
    });
    await vote(db, scope(live), a.key, cast);
    const state = await get(live);
    expect(state.scores?.map((c) => c.votes)).toEqual([1, 1, 0]);
    expect(state.totals).toEqual({ eligible: 800, received: 2, present: 0 });
    const call = (me: typeof owner) =>
      asUser(me, (q) => attendance(q, live.school, live.id, live.round!), db);
    await expect(call(outside)).rejects.toMatchObject({ status: 403 });
    await expect(get(live, outside)).rejects.toMatchObject({ status: 403 });
    await expect(
      op(live, { action: 'pause', round: live.round!, revision: live.revision }, outside),
    ).rejects.toMatchObject({ status: 403 });
    const row = (await call(owner))[0];
    const mark = (me: typeof owner, present = true) =>
      asUser(
        me,
        (q) => markAttendance(q, live.school, live.id, row.id, present, row.revision, live.round!),
        db,
      );
    await expect(mark(outside)).rejects.toMatchObject({ status: 403 });
    await Promise.all([mark(owner), mark(owner)]);
    expect((await get(live)).totals?.present).toBe(1);
    await expect(mark(owner, false)).rejects.toMatchObject({ status: 409 });
    await ctl(live, 'close');
    await expect(call(outside)).rejects.toMatchObject({ status: 403 });
    expect((await call(owner)).filter((v) => v.present)).toHaveLength(1);
  });
  it('recusa código expirado e impede que um envio atrasado registre uma sessão cancelada', async () => {
    const d = await draft(),
      device = await pair(d.station);
    const pending = await terminalState(db, makeKey());
    if (pending.state !== 'new') throw Error();
    await db.transaction((q) =>
      q("update urna.pairing_codes set expires_at=now()-interval '1 minute' where code=$1", [
        pending.code,
      ]),
    );
    await expect(
      op(d.station, { action: 'pair', code: pending.code, label: '' }),
    ).rejects.toMatchObject({ status: 409 });
    const live = await open(device.info);
    const { session, choices } = await begin(live, device.key);
    for (const action of ['status', 'cancel'] as const)
      expect(await vote(db, scope(live), device.key, { action, session })).toEqual({ recorded: false });
    expect(
      await vote(db, scope(live), device.key, { action: 'cast', session, choice: choices[0].id }),
    ).toEqual({ error: 'expired' });
    expect((await get(live)).totals?.received).toBe(0);
  });
});
