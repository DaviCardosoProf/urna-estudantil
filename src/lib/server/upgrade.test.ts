import { asUser, type Query } from './db';
import { checkedDatabase } from './embedded';
import { changePreparation } from './preparation';
import { operate, makeKey, terminalState, attendance, markAttendance } from './polling';
import { reportRounds, rollForReport } from './reports';
import { vote } from './vote';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
it('preserva escolas e rascunhos ao aplicar a preparação e a votação sobre a etapa 3', async () => {
  const db = new PGlite();
  const migrations = readdirSync('supabase/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const apply = async (file: string) =>
    db.transaction((tx) => tx.exec(readFileSync('supabase/migrations/' + file, 'utf8')));
  try {
    for (const file of migrations.slice(0, 3)) await apply(file);
    const former = randomUUID();
    const owner = randomUUID();
    await db.exec(`
   insert into urna.schools(name,owner_id) values('Escola anterior','${owner}');
   insert into urna.memberships(school_id,person_id,email,profile,rights)
    select id,'${former}','anterior@example.test','admin',enum_range(null::urna.permission) from urna.schools;
   insert into urna.invitations(school_id,email,profile,rights)
    select id,'pendente@example.test','admin',enum_range(null::urna.permission) from urna.schools;
   insert into urna.elections(school_id,title) select id,'Grêmio anterior' from urna.schools;
   insert into urna.students(school_id,name,classroom) select id,'Aluno de teste','9º A' from urna.schools;
  `);
    for (const file of migrations.slice(3)) await apply(file);
    const { rows } = await db.query(
      'select e.title,e.rules,s.name from urna.elections e join urna.students s on s.school_id=e.school_id',
    );
    expect(rows).toEqual([
      {
        title: 'Grêmio anterior',
        rules: { victory: 'absolute', single: 'direct', tie: 'vote' },
        name: 'Aluno de teste',
      },
    ]);
    for (const id of [former, owner]) {
      await db.transaction(async (tx) => {
        await tx.query("select set_config('urna.person',$1,true)", [id]);
        await tx.exec('set local role urna_access');
        for (const name of ['schools', 'elections', 'students']) {
          expect((await tx.query('select * from urna.' + name)).rows).toHaveLength(
            id === owner ? 1 : 0,
          );
        }
        expect(
          (
            await tx.query(
              "select has_function_privilege('urna.accept_invite(uuid)','EXECUTE') as can_accept",
            )
          ).rows,
        ).toEqual([{ can_accept: false }]);
      });
    }
  } finally {
    await db.close();
  }
});

it('atualiza uma escola com eleição arquivada sem recontar votos ou reconstruir a chamada', async () => {
  const pg = new PGlite();
  try {
    const migrations = readdirSync('supabase/migrations')
      .filter((f) => f.endsWith('.sql'))
      .sort();
    const index = migrations.findIndex((f) => f.endsWith('_leitura_historica.sql'));
    expect(index).toBeGreaterThan(0);
    const apply = (file: string) =>
      pg.transaction((tx) => tx.exec(readFileSync('supabase/migrations/' + file, 'utf8')));
    for (const file of migrations.slice(0, index)) await apply(file);
    const db = await checkedDatabase(pg);
    const owner = { id: randomUUID(), email: 'teste@example.test' };
    const admin = <T>(fn: (q: Query) => Promise<T>) => asUser(owner, fn, db);
    const school = (
      await admin((q) => q<{ id: string }>("select create_school('Escola Horizonte') id"))
    )[0].id;
    const election = randomUUID();
    await pg.query(
      "insert into urna.students(school_id,name,classroom) values($1,'Estudante','8º B')",
      [school],
    );
    await pg.query("insert into urna.elections(school_id,id,title) values($1,$2,'Grêmio')", [
      school,
      election,
    ]);
    const draft = await admin((q) =>
      changePreparation(q, school, election, {
        revision: 1,
        action: { type: 'slate', name: 'Nova Geração', number: 10, approved: true, avatar: 'icon:1' },
      }),
    );
    const command = (action: unknown) => admin((q) => operate(q, school, election, action));
    const key = makeKey(),
      device = await terminalState(db, key);
    if (device.state !== 'new') throw Error('Pareamento indisponível');
    const paired = await command({ action: 'pair', label: '', code: device.code });
    const live = await command({
      action: 'open',
      revision: draft.revision,
      version: paired.ready!.version,
    });
    const round = live.round!;
    const scope = { school, election, round };
    const session = await vote(db, scope, key, { action: 'start' });
    if (!('session' in session)) throw Error('Sessão indisponível');
    await vote(db, scope, key, {
      action: 'cast',
      session: session.session,
      choice: session.choices[0].id,
    });
    const [row] = await admin((q) => attendance(q, school, election, round));
    await admin((q) => markAttendance(q, school, election, row.id, true, row.revision, round));
    await command({ action: 'close', round, revision: live.revision });
    await command({ action: 'settle', operation: 'finish', round, present: 1, selected: [] });
    await pg.exec("update urna.students set name='Nome posterior'");
    const saved = async () =>
      Promise.all(
        [
          'schools',
          'students',
          'elections',
          'attendance',
          'round_reports',
          'ballots',
          'voting_rounds',
          'voting_sessions',
        ].map(async (table) => (await pg.query('select * from urna.' + table + ' order by 1')).rows),
      );
    const before = await saved();
    expect(before.every((rows) => rows.length === 1)).toBe(true);
    await apply(migrations[index]);
    expect(await saved()).toEqual(before);
    const [turn] = await admin((q) => reportRounds(q, school, election));
    expect(turn).toMatchObject({ id: round, eligible: 1, present: 1, received: 1 });
    expect(await admin((q) => rollForReport(q, school, election, turn))).toMatchObject([
      { name: 'Estudante', present: true },
    ]);
    const grants = await pg.query(
      "select bool_or(has_function_privilege('urna_kiosk',oid,'EXECUTE')) as kiosk from pg_proc where pronamespace='urna'::regnamespace and proname in ('historical_roll','report_index')",
    );
    expect(grants.rows).toEqual([{ kiosk: false }]);
  } finally {
    await pg.close();
  }
});
