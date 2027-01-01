import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../.urna-hml/instalar.sql', import.meta.url), 'utf8');
const db = new PGlite();
try {
  // Apenas as interfaces das duas extensões externas são simuladas. Sem credenciais persistidas.
  await db.exec(`create schema auth; create table auth.users(id uuid);
    create schema vault;
    create function vault.create_secret(text,text,text) returns uuid
    language sql as 'select gen_random_uuid()';`);
  await db.exec(sql);
  const { rows } = await db.query(`select count(*)::int as total, bool_and(relrowsecurity) as rls
    from pg_class where relnamespace='urna'::regnamespace and relkind='r'`);
  assert.deepEqual(rows, [{ total: 18, rls: true }]);
  const { rows: roles } = await db.query(`select
    pg_has_role('urna_runtime','urna_ensaio','MEMBER') as allowed,
    has_schema_privilege('urna_ensaio','urna','USAGE') as election,
    has_schema_privilege('urna_kiosk','urna_ensaio','USAGE') as kiosk,
    has_schema_privilege('urna_access','urna_ensaio','USAGE') as administrator,
    (select relrowsecurity from pg_class where oid='urna_ensaio.grupos'::regclass) as rls`);
  assert.deepEqual(roles, [
    { allowed: true, election: false, kiosk: false, administrator: false, rls: true },
  ]);
  const { rows: counts } = await db.query(`select
    (select count(*) from urna.schools) + (select count(*) from urna.students) +
    (select count(*) from urna.ballots) as entries`);
  assert.equal(Number(counts[0].entries), 0);
  await assert.rejects(db.exec(sql), /Instalação cancelada/);
  await db.exec('rollback;');
  console.log(
    'Instalação local verificada. 18 tabelas protegidas, base vazia e reaplicação bloqueada.',
  );
} finally {
  await db.close();
}
