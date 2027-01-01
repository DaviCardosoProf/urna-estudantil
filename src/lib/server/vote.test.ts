import { describe, expect, it, beforeAll, beforeEach, afterAll } from 'vitest';
import { embedded, type Database } from './db';
import { device, prepareExamples } from './rehearsal';
import { vote, type Scope } from './vote';
import type { Choice } from '../voting';

let db: Database, a: Scope, b: Scope, keyA: string, keyB: string;
async function begin(scope: Scope, key: string) {
  const reply = await vote(db, scope, key, { action: 'start' });
  if (!('session' in reply)) throw Error(JSON.stringify(reply));
  return reply;
}
function send(scope: Scope, key: string, session: string, choice: Choice) {
  return vote(db, scope, key, { action: 'cast', session, choice: choice.id });
}
const totals = () =>
  db.transaction((q) =>
    q<{ received: number; count: number }>(
      `
 select r.received, count(b.id)::integer as count from urna.voting_rounds r
 left join urna.ballots b on b.round_id=r.id where r.id in ($1,$2) group by r.id order by r.received desc`,
      [a.round, b.round],
    ),
  );
beforeAll(async () => {
  db = process.env.URNA_TEST_PG_BIN
    ? await (await import('../../../tests/postgres')).freshPostgres(process.env.URNA_TEST_PG_BIN)
    : await embedded();
});
beforeEach(async () => {
  [a, b] = (await prepareExamples(db)).examples;
  keyA = await device(db, a);
  keyB = await device(db, b);
});
afterAll(async () => db?.close());
describe('primeiro voto de teste', () => {
  it('confirma uma única cédula, mesmo sem a resposta inicial, sem marcar presença', async () => {
    const [first, other] = await Promise.all([begin(a, keyA), begin(b, keyB)]);
    expect(first.choices.map((x) => x.label)).toEqual([
      'Voz Ativa',
      'Nova Geração',
      'Em branco',
      'Nulo',
    ]);
    expect(other.choices.map((x) => x.label)).toEqual([
      'Onda Jovem',
      'Ponto de Encontro',
      'Raízes',
      'Novo Dia',
      'Inspira',
      'Em branco',
      'Nulo',
    ]);
    expect((await begin(a, keyA)).session).toBe(first.session);
    await send(a, keyA, first.session, first.choices[0]);
    expect(await vote(db, a, keyA, { action: 'status', session: first.session })).toEqual({
      recorded: true,
    });
    expect(await send(a, keyA, first.session, first.choices[0])).toEqual({ recorded: true });
    expect(await send(a, keyA, first.session, first.choices[1])).toEqual({ recorded: true });
    expect(await totals()).toEqual([
      { received: 1, count: 1 },
      { received: 0, count: 0 },
    ]);
    expect(
      await db.transaction((q) =>
        q('select id from urna.attendance where present and school_id=$1', [a.school]),
      ),
    ).toEqual([]);
    expect(
      await db.transaction((q) => q('select choice_id from urna.ballots where round_id=$1', [a.round])),
    ).toEqual([{ choice_id: first.choices[0].id }]);
    expect(await vote(db, a, keyA, { action: 'start' })).toEqual({ error: 'interval' });
    expect(
      await db.transaction((q) =>
        q(
          "select column_name from information_schema.columns where table_schema='urna' and table_name='ballots' order by ordinal_position",
        ),
      ),
    ).toEqual(['id', 'round_id', 'choice_id'].map((column_name) => ({ column_name })));
  });
  it('recusa escola, dispositivo, turno, opção e sessão trocados', async () => {
    const { session, choices } = await begin(b, keyB);
    const stranger = await device(db, b);
    const [{ id }] = await db.transaction((q) =>
      q<{ id: string }>('select id from urna.round_choices where round_id=$1 limit 1', [a.round]),
    );
    expect(await send(b, keyB, session, { ...choices[0], id })).toEqual({ error: 'choice' });
    expect(await send(b, stranger, session, choices[0])).toEqual({ error: 'denied' });
    expect(await send({ ...b, school: a.school }, keyB, session, choices[0])).toEqual({
      error: 'denied',
    });
    expect(await send({ ...b, round: a.round }, keyB, session, choices[0])).toEqual({
      error: 'denied',
    });
    expect(await vote(db, a, keyA, { action: 'status', session })).toEqual({ error: 'denied' });
    expect(await vote(db, b, keyB, { action: 'status', session })).toEqual({ recorded: false });
    expect(await vote(db, b, keyB, { action: 'cancel', session })).toEqual({ recorded: false });
    expect(await send(b, keyB, session, choices[0])).toEqual({ error: 'expired' });
  });
  it('invalida uma sessão ao pausar e mantém a autorização do dispositivo na retomada', async () => {
    const { session, choices } = await begin(b, keyB);
    const phase = (value: string) =>
      db.transaction((q) => q('update urna.voting_rounds set phase=$1 where id=$2', [value, b.round]));
    await phase('paused');
    expect(await send(b, keyB, session, choices[0])).toEqual({ error: 'paused' });
    await phase('open');
    expect(await send(b, keyB, session, choices[0])).toEqual({ error: 'expired' });
    const fresh = await begin(b, keyB);
    expect(fresh.session).not.toBe(session);
    await db.transaction((q) =>
      q("update urna.voting_sessions set expires_at=now()-interval '1 second' where id=$1", [
        fresh.session,
      ]),
    );
    expect(await send(b, keyB, fresh.session, choices[0])).toEqual({ error: 'expired' });
    expect(await totals()).toEqual([
      { received: 0, count: 0 },
      { received: 0, count: 0 },
    ]);
  });
  it('limita envios simultâneos da mesma sessão e mantém as escolas independentes', async () => {
    const newA = await device(db, a);
    const x = await begin(a, newA),
      y = await begin(b, keyB);
    const replies = await Promise.all([
      send(a, newA, x.session, x.choices[2]),
      send(b, keyB, y.session, y.choices[3]),
      ...Array.from({ length: 6 }, () => send(a, newA, x.session, x.choices[2])),
    ]);
    for (const reply of replies) expect(reply).toEqual({ recorded: true });
    expect(await totals()).toEqual([
      { received: 1, count: 1 },
      { received: 1, count: 1 },
    ]);
  });
  it('preserva a última vaga na disputa entre duas urnas com 799 de 800 cédulas', async () => {
    const k1 = await device(db, a),
      k2 = await device(db, a);
    const x = await begin(a, k1),
      y = await begin(a, k2);
    await db.transaction(async (q) => {
      await q('insert into urna.ballots(round_id,choice_id) select $1,$2 from generate_series(1,799)', [
        a.round,
        x.choices[0].id,
      ]);
      await q('update urna.voting_rounds set received=799 where id=$1', [a.round]);
    });
    expect((await totals())[0]).toEqual({ received: 799, count: 799 });
    const votes = [
      () => send(a, k1, x.session, x.choices[0]),
      () => send(a, k2, y.session, y.choices[1]),
    ];
    const result = await Promise.all(votes.map((fn) => fn()));
    expect(result).toEqual(expect.arrayContaining([{ recorded: true }, { error: 'full' }]));
    expect(await votes[result.findIndex((r) => 'recorded' in r)]()).toEqual({ recorded: true });
    expect(await totals()).toEqual([
      { received: 800, count: 800 },
      { received: 0, count: 0 },
    ]);
  });
  it('rejeita a opção de um turno anterior da mesma eleição e fecha a urna ao arquivar', async () => {
    const original = await begin(a, keyA);
    const next = await db.transaction(async (q) => {
      await q("update urna.voting_rounds set phase='closed' where id=$1", [a.round]);
      const [{ id }] = await q<{ id: string }>(
        "insert into urna.voting_rounds(school_id,election_id,phase,eligible,number) values($1,$2,'open',800,2) returning id",
        [a.school, a.election],
      );
      await q(
        "insert into urna.round_choices(round_id,position,kind,label) values($1,1,'slate','Nova Geração')",
        [id],
      );
      return { ...a, round: id };
    });
    const fresh = await begin(next, keyA);
    expect(await send(a, keyA, original.session, original.choices[0])).toEqual({ error: 'closed' });
    expect(await send(next, keyA, fresh.session, original.choices[1])).toEqual({ error: 'choice' });
    await db.transaction((q) =>
      q("update urna.elections set phase='archived' where id=$1", [a.election]),
    );
    expect(await send(next, keyA, fresh.session, fresh.choices[0])).toEqual({ error: 'denied' });
  });
  it('impede leitura direta de cédulas e bloqueia a urna revogada', async () => {
    for (const role of ['urna_kiosk', 'urna_access']) {
      await expect(
        db.transaction(async (q) => {
          await q('set local role ' + role);
          await q('select * from urna.ballots');
        }),
      ).rejects.toMatchObject({ code: '42501' });
    }
    const key = await device(db, b);
    const s = await begin(b, key);
    await db.transaction((q) =>
      q('update urna.voting_devices set enabled=false where election_id=$1', [b.election]),
    );
    expect(await send(b, key, s.session, s.choices[0])).toEqual({ error: 'denied' });
  });
});
