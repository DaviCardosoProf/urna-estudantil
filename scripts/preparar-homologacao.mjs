import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const sql = new URL('supabase/migrations/', root);
const files = (await readdir(sql)).filter((f) => /^\d{14}_[a-z0-9_]+\.sql$/.test(f)).sort();
const parts = await Promise.all(
  files.map(async (file) => '-- ' + file + '\n' + (await readFile(new URL(file, sql), 'utf8'))),
);
const provision = await readFile(new URL('supabase/provisionar-homologacao.sql', root), 'utf8');
const folder = new URL('.urna-hml/', root);
await mkdir(folder, { recursive: true });
const script = new URL('instalar.sql', folder);
const guard = `-- Instalação inicial em projeto Supabase vazio. Não execute em produção.
begin;
do $check$
begin
  if exists(select from pg_namespace where nspname in ('urna','local_auth'))
     or exists(select from pg_roles where rolname in ('urna_access','urna_kiosk','urna_runtime','urna_ensaio'))
     or exists(select from pg_tables where schemaname='public')
     or exists(select from auth.users) then
    raise exception 'O projeto já possui dados ou estrutura. Instalação cancelada.';
  end if;
end
$check$;`;
await writeFile(script, [guard, ...parts, provision, 'commit;\n'].join('\n'));
console.log(files.length, 'migrações em transação única. Revise e execute apenas no projeto vazio.');
console.log(fileURLToPath(script));
