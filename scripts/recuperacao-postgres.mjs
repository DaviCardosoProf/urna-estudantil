// O destino só pode ser o contêiner anônimo criado aqui. Nenhuma URL de banco é aceita.
import { seal, unseal } from './protecao-backup.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { readFileSync } from 'node:fs';

const image =
  'postgres:17-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325';
const options = { windowsHide: true, timeout: 150000, maxBuffer: 256 * 1024 * 1024 };
function docker(args, input) {
  const result = spawnSync('docker', args, { ...options, input });
  if (result.status !== 0) {
    // Uma mensagem do psql pode conter os valores de uma linha. Nunca a imprima.
    const message = String(result.stderr);
    const line = message.match(/(?:line |<stdin>:)(\d+)/)?.[1];
    throw Error(
      'Falha no Docker ou PostgreSQL (' +
        (args[0] === 'exec' ? args[3] : args[0]) +
        ')' +
        (line ? ' na linha ' + line : '') +
        '. Confira o serviço local, o espaço e a versão do banco.',
    );
  }
  return result.stdout;
}
export async function withPostgres(callback) {
  const name = 'urna-restauro-' + randomUUID();
  const id = docker([
    'run',
    '--rm',
    '-d',
    '--name',
    name,
    '--network',
    'none',
    '--tmpfs',
    '/var/lib/postgresql/data:rw,nosuid,nodev,size=768m',
    '--tmpfs',
    '/tmp:rw,nosuid,nodev,size=128m',
    '-e',
    'POSTGRES_HOST_AUTH_METHOD=trust',
    image,
    'postgres',
    '-c',
    'listen_addresses=',
    '-c',
    'log_min_messages=panic',
    '-c',
    'log_min_error_statement=panic',
  ])
    .toString()
    .trim();
  assert.match(id, /^[a-f0-9]{64}$/);
  try {
    const run = (args, input) => docker(['exec', '-i', id, ...args], input);
    const sql = (db, input) =>
      run(['psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', db, '-f', '-'], input)
        .toString()
        .trim();
    const create = (db) => run(['createdb', '-U', 'postgres', db]);
    const dump = (db) => run(['pg_dump', '-U', 'postgres', '-Fc', '--schema=urna', db]);
    const restore = (db, archive) =>
      run(
        ['pg_restore', '-U', 'postgres', '--exit-on-error', '--single-transaction', '-d', db],
        archive,
      );
    for (let i = 0; i < 80; i++) {
      // O processo 1 só vira postgres após a inicialização temporária da imagem.
      if (run(['cat', '/proc/1/comm']).toString().trim() === 'postgres') {
        try {
          if (sql('postgres', 'select 1;') === '1') break;
        } catch {}
      }
      await sleep(300);
    }
    sql(
      'postgres',
      `create role urna_access nologin nosuperuser nobypassrls;
    create role urna_kiosk nologin nosuperuser nobypassrls;
    create role urna_runtime nologin noinherit nosuperuser nobypassrls;
    grant urna_access, urna_kiosk to urna_runtime;`,
    );
    const records = (db) =>
      run([
        'pg_dump',
        '-U',
        'postgres',
        '--data-only',
        '--schema=urna',
        '--exclude-table-data=urna.pairing_codes',
        db,
      ]);
    return await callback({ sql, create, dump, restore, records });
  } finally {
    docker(['rm', '-f', id]);
  }
}
export function loadRecords(sql, db, records) {
  // O dump das linhas já contém as regras vigentes à época da eleição.
  // O gatilho de novos rascunhos não deve sobrescrever essas escolhas.
  sql(db, 'alter table urna.elections disable trigger election_defaults;');
  sql(db, records);
  sql(db, 'alter table urna.elections enable trigger election_defaults;');
}
export function checkRestored(sql, db) {
  const report = JSON.parse(
    sql(
      db,
      `
 select json_build_object(
 'tabelas',(select count(*) from pg_class where relnamespace='urna'::regnamespace and relkind='r'),
 'protegidas',(select count(*) from pg_class where relnamespace='urna'::regnamespace and relkind='r' and relrowsecurity),
 'escolas',(select count(*) from urna.schools),
 'alunos',(select count(*) from urna.students),
 'cedulas',(select count(*) from urna.ballots),
 'relatorios',(select count(*) from urna.round_reports),
 'turnos',(select count(*) from urna.voting_rounds),
 'divergencias',(select count(*) from urna.voting_rounds r where
    r.received<>(select count(*) from urna.ballots b where b.round_id=r.id) or
    r.received<>(select count(*) from urna.voting_sessions s where s.round_id=r.id and s.state='recorded')),
 'permissoes',not has_schema_privilege('urna_runtime','urna','USAGE')
   and has_table_privilege('urna_access','urna.schools','SELECT')
   and not has_table_privilege('urna_access','urna.ballots','SELECT')
   and not has_table_privilege('urna_kiosk','urna.students','SELECT')
   and has_function_privilege('urna_access','urna.historical_roll(uuid,uuid,uuid)','EXECUTE')
   and not has_function_privilege('urna_kiosk','urna.historical_roll(uuid,uuid,uuid)','EXECUTE')
   and has_function_privilege('urna_kiosk','urna.terminal_state(text,text)','EXECUTE')
 );`,
    ),
  );
  assert.equal(report.tabelas, 18);
  assert.equal(report.protegidas, report.tabelas);
  assert.equal(report.divergencias, 0);
  assert.equal(report.permissoes, true);
  return report;
}
export async function drill(data, tables, structure) {
  assert.equal(process.env.URNA_MEMORY, '1');
  assert.equal(process.env.URNA_DATABASE_URL, '');
  assert.equal(data.ballots.length, 820);
  const ddl = readFileSync(structure, 'utf8');
  assert.equal(ddl.match(/CREATE TABLE[^\n]*"urna"\./g)?.length, 18);
  await withPostgres(({ sql, create, dump, restore, records }) => {
    create('origem');
    sql('origem', ddl);
    checkRestored(sql, 'origem');
    const tag = '$d' + randomUUID().replaceAll('-', '') + '$';
    const changes = tables.map((t) => {
      assert.match(t, /^[a-z_]+$/);
      const json = JSON.stringify(data[t]);
      assert.ok(!json.includes(tag));
      return (
        'insert into urna.' +
        t +
        ' select * from jsonb_populate_recordset(null::urna.' +
        t +
        ',' +
        tag +
        json +
        tag +
        '::jsonb);'
      );
    });
    sql(
      'origem',
      [
        'begin;',
        'alter table urna.elections disable trigger election_defaults;',
        ...changes,
        'alter table urna.elections enable trigger election_defaults;',
        'commit;',
      ].join('\n'),
    );
    const before = checkRestored(sql, 'origem');
    create('copia');
    sql('copia', ddl);
    loadRecords(sql, 'copia', records('origem'));
    const archive = dump('copia');
    const blob = seal(archive);
    const saved = unseal(blob);
    assert.ok(saved.equals(archive));
    assert.throws(() => unseal(blob.subarray(0, Math.floor(blob.length / 2))), /integridade/);
    console.log('Cópia de ensaio validada com a proteção do Windows. Arquivo incompleto recusado.');
    create('restaurada');
    restore('restaurada', saved);
    const after = checkRestored(sql, 'restaurada');
    assert.deepEqual(after, before);
    for (const t of tables) {
      if (t === 'pairing_codes') {
        assert.equal(sql('restaurada', 'select count(*) from urna.pairing_codes;'), '0');
        continue;
      }
      const q =
        'select to_jsonb(t)::text from urna.' + t + ' t order by to_jsonb(t)::text collate "C";';
      assert.ok(sql('origem', q) === sql('restaurada', q), 'Diferença em ' + t);
    }
    for (const r of data.round_reports) {
      const owner = data.schools.find((s) => s.id === r.school_id).owner_id;
      for (const uuid of [owner, r.school_id, r.election_id, r.round_id])
        assert.match(uuid, /^[a-f0-9-]{36}$/);
      const rows = sql(
        'restaurada',
        `begin; set local role urna_access; set local urna.person='${owner}';
       select count(*),count(*) filter(where present) from urna.historical_roll('${r.school_id}','${r.election_id}','${r.round_id}');
       select count(*) from urna.schools where owner_id<>'${owner}'; rollback;`,
      );
      assert.equal(rows, r.body.eligible + '|' + r.body.present + '\n0');
    }
    console.log(
      'PostgreSQL 17 restaurado em base independente. Todas as linhas, permissões e listas de presença conferidas.',
      after,
    );
  });
}
