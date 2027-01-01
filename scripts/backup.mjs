import { seal, unseal } from './protecao-backup.mjs';
// A única comunicação remota é o pg_dump de leitura no projeto oficial.
// A restauração ocorre exclusivamente no contêiner descartável sem rede.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { withPostgres, checkRestored, loadRecords } from './recuperacao-postgres.mjs';

const reference = 'qdjvmklybhxfpelpvmkz';
const all = [
  'schools',
  'elections',
  'memberships',
  'invitations',
  'files',
  'students',
  'import_formats',
  'slates',
  'voter_exceptions',
  'election_snapshot',
  'voting_rounds',
  'round_choices',
  'voting_devices',
  'voting_sessions',
  'ballots',
  'attendance',
  'round_reports',
  'pairing_codes',
];
const maxBuffer = 256 * 1024 * 1024;
const win = { windowsHide: true, maxBuffer, timeout: 240000 };
const folder = join(process.env.LOCALAPPDATA ?? '', 'UrnaEstudantil', 'Backups');
const allowed = /^urna-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.dpapi$/;
function extract(data) {
  const base =
    'supabase db dump --agent no --output-format text --remote=' + reference + ' --schema urna';
  const cmd = data ? base + ' --data-only --use-copy --exclude urna.pairing_codes' : base;
  const { status, stdout } = spawnSync(cmd, { ...win, shell: true });
  if (status !== 0 || !stdout.length)
    throw Error(
      'Falha na leitura do Supabase. Confira a CLI, a sessão, o Docker e o limite de 256 MiB.',
    );
  const text = stdout.toString('utf8');
  const names = [
    ...text.matchAll(
      data
        ? /^COPY "?([a-z_]+)"?\."?([a-z_]+)"? /gm
        : /^CREATE TABLE (?:IF NOT EXISTS )?"?([a-z_]+)"?\."?([a-z_]+)"? /gm,
    ),
  ];
  const expected = all.filter((n) => !data || n !== 'pairing_codes');
  if (
    names.length !== expected.length ||
    expected.some((n) => !names.some((m) => m[1] === 'urna' && m[2] === n))
  )
    throw Error('A estrutura exportada mudou. Confira a lista das tabelas antes de guardar a cópia.');
  return stdout;
}
function open(file) {
  return unseal(readFileSync(file));
}
function directory() {
  assert.ok(
    process.platform === 'win32' && process.env.LOCALAPPDATA,
    'Execute no perfil do Windows que guarda as cópias.',
  );
  const normalized = resolve(folder).toLowerCase();
  if (
    normalized.includes('onedrive') ||
    normalized.startsWith('\\\\') ||
    normalized.startsWith(resolve('.').toLowerCase() + '\\')
  )
    throw Error('Escolha um perfil local fora do OneDrive e do projeto.');
  mkdirSync(folder, { recursive: true });
}
async function verify(file) {
  await withPostgres(({ create, sql, restore }) => {
    create('verificacao');
    restore('verificacao', open(file));
    console.log('Cópia recuperada e conferida.', checkRestored(sql, 'verificacao'));
  });
}
async function backup() {
  console.log('Conferindo a estrutura e lendo apenas o esquema urna.');
  const schema = extract(false);
  const records = extract(true);
  const name = 'urna-' + new Date().toISOString().replace(/[:.]/g, '-') + '.dpapi';
  const final = join(folder, name),
    temp = final + '.parcial';
  await withPostgres(({ create, sql, dump, restore }) => {
    create('origem');
    sql('origem', schema);
    loadRecords(sql, 'origem', records);
    const before = checkRestored(sql, 'origem');
    const archive = dump('origem');
    const blob = seal(archive);
    writeFileSync(temp, blob, { flag: 'wx', flush: true });
    const saved = open(temp);
    assert.ok(saved.equals(archive), 'O arquivo não corresponde à cópia gerada.');
    create('recuperada');
    restore('recuperada', saved);
    const after = checkRestored(sql, 'recuperada');
    assert.deepEqual(after, before);
    for (const t of all) {
      const q =
        'select to_jsonb(t)::text from urna.' + t + ' t order by to_jsonb(t)::text collate "C";';
      assert.ok(sql('origem', q) === sql('recuperada', q), 'Falha ao recuperar ' + t);
    }
    if (existsSync(final)) throw Error('Já existe uma cópia com esse nome.');
    renameSync(temp, final);
    console.log('Cópia protegida e restaurada com todas as linhas conferidas.', after);
    console.log(final);
  });
}
try {
  const [mode, name] = process.argv.slice(2);
  if (mode === 'estrutura') {
    const schema = extract(false);
    mkdirSync('.urna-recuperacao', { recursive: true });
    writeFileSync('.urna-recuperacao/estrutura.sql', schema);
    console.log('Estrutura oficial atualizada sem registros.');
  } else {
    directory();
    if (mode === 'criar') await backup();
    else if (mode === 'verificar') {
      const file =
        name ??
        readdirSync(folder)
          .filter((n) => allowed.test(n))
          .sort()
          .at(-1);
      if (!file || !allowed.test(file))
        throw Error('Cópia não localizada. Informe apenas o nome do arquivo .dpapi.');
      await verify(join(folder, file));
    } else throw Error('Use criar, verificar ou estrutura.');
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
