import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { asUser, embedded, type Database } from './db';
import { legacyAttendance } from './overview';
import { view, change, requireOwner } from './portal';
import type { Identity } from '../access';

const person = () => ({ id: randomUUID(), email: randomUUID() + '@example.test' });
const a = person(),
  b = person();
let db: Database, sa: string, sb: string, first: string, second: string;
const act = (me: Identity, values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return asUser(me, (q) => change(q, f), db);
};
const panel = (me: Identity, id: string) => asUser(me, (q) => view(q, id), db);
beforeAll(async () => {
  db = process.env.URNA_TEST_PG_BIN
    ? await (await import('../../../tests/postgres')).freshPostgres(process.env.URNA_TEST_PG_BIN)
    : await embedded();
  expect((await panel(a, '')).schools).toHaveLength(0);
  sa = (await act(a, { action: 'school', name: 'Alfa' })).school!;
  sb = (await act(b, { action: 'school', name: 'Beta' })).school!;
  await act(b, { action: 'draft', school: sb, title: 'Grêmio 2027' });
  await act(b, { action: 'draft', school: sb, title: 'Grêmio 2028' });
  [first, second] = (await panel(b, sb)).elections.map((e) => e.id);
  await db.transaction(async (q) => {
    await q("update urna.elections set phase='open' where id=$1", [first]);
    await q("insert into urna.attendance(school_id,election_id,name) values($1,$2,'Teste')", [
      sb,
      first,
    ]);
    await q(
      "insert into urna.files(school_id,election_id,required,body) values($1,$2,'partial','placar'),($1,$2,'checkin','chamada')",
      [sb, first],
    );
  });
});
afterAll(async () => db.close());
describe('Acesso por escola', () => {
  it('isola as escolas na aplicação e no banco', async () => {
    expect((await panel(a, sb)).schools.map((s) => s.id)).toEqual([sa]);
    await expect(act(a, { action: 'rename', name: 'Mudou', school: sb })).rejects.toMatchObject({
      status: 403,
    });
    expect(
      await asUser(
        a,
        (q) => q('update schools set name=$1 where id=$2 returning id', ['Outro', sb]),
        db,
      ),
    ).toHaveLength(0);
    expect(await asUser(a, (q) => q('select * from files'), db)).toHaveLength(0);
  });
  it('uma conta alterna entre suas escolas, sem vincular terceiros', async () => {
    const me = person();
    const home = (await act(me, { action: 'school', name: 'Aurora', owner_id: b.id })).school!;
    const other = (await act(me, { action: 'school', name: 'Horizonte' })).school!;
    expect((await panel(me, sb)).schools.map((s) => s.id)).toEqual([home, other]);
    expect((await panel(me, sb)).school?.id).toBe(home);
    expect((await panel(me, other)).school?.id).toBe(other);
    expect((await act(me, { action: 'switch', school: other })).school).toBe(other);
    await act(me, { action: 'rename', school: home, name: 'Central' });
    expect((await panel(me, home)).school?.name).toBe('Central');
    expect(
      await db.transaction((q) => q('select * from urna.memberships where school_id=$1', [home])),
    ).toEqual([]);
    expect((await panel(b, home)).school?.id).toBe(sb);
  });
  it('somente o proprietário acessa chamada e arquivos das suas eleições', async () => {
    expect(await panel(b, sb)).not.toHaveProperty('attendance');
    expect(await asUser(b, (q) => legacyAttendance(q, sb, first), db)).toHaveLength(1);
    await expect(asUser(a, (q) => legacyAttendance(q, sb, first), db)).rejects.toMatchObject({
      status: 403,
    });
    expect(await asUser(b, (q) => q('select * from files'), db)).toHaveLength(2);
    for (const action of ['switch', 'draft'])
      await expect(act(a, { action, school: sb })).rejects.toMatchObject({ status: 403 });
    await expect(asUser(b, (q) => requireOwner(q, sb, second), db)).resolves.toBeUndefined();
    await expect(asUser(b, (q) => requireOwner(q, sa, first), db)).rejects.toMatchObject({
      status: 403,
    });
    expect(
      await asUser(
        a,
        (q) => q('update attendance set present=true where election_id=$1 returning id', [first]),
        db,
      ),
    ).toEqual([]);
    await expect(
      asUser(
        a,
        (q) => q("insert into elections(school_id,title) values($1,'Outra eleição')", [sb]),
        db,
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      asUser(b, (q) => q('update schools set owner_id=$1 where id=$2', [a.id, sb]), db),
    ).rejects.toMatchObject({ code: '42501' });
  });
  it('desativa convites, perfis e delegação inclusive no banco', async () => {
    for (const action of ['invite', 'edit', 'remove', 'cancel', 'accept']) {
      await expect(
        act(b, { action, school: sb, profile: 'admin', email: a.email, invite: randomUUID() }),
      ).rejects.toMatchObject({ status: 400 });
    }
    for (const sql of [
      'select * from memberships',
      'select * from invitations',
      'select accept_invite(gen_random_uuid())',
      "insert into invitations(school_id,email,profile,rights) values(gen_random_uuid(),'teste@example.test','admin','{team}')",
      "update memberships set rights='{team}'",
    ]) {
      await expect(asUser(b, (q) => q(sql), db)).rejects.toMatchObject({ code: '42501' });
    }
  });
});
