// Monta uma pasta nova pelo conteúdo permitido. Nunca copia o banco local, variáveis ou testes.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, copyFile, writeFile, lstat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
const project = JSON.parse(await readFile('.vercel/project.json', 'utf8'));
const { projectId, orgId, projectName } = project;
assert.equal(projectName, 'urna-estudantil');
assert.equal(projectId, 'prj_MXc5VEWYotwopabj127sMkaPP3gv');
assert.equal(orgId, 'team_FO5HsENzIGIFV5j7mncxELAy');
const files = [
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'vercel.json',
  'scripts/build-vercel.mjs',
  'static/marca.svg',
  'static/urna-inicio.svg',
  'static/guia/inicio.png',
  'static/guia/cedula.png',
  'static/guia/revisao.png',
  'static/guia/registro.png',
  'static/guia/estudantes.png',
  'static/guia/chapas.png',
  'static/guia/rede.png',
  'static/guia/urnas.png',
  'static/guia/abertura.png',
  'static/guia/participacao.png',
  'static/guia/apuracao.png',
  'static/guia/relatorios.png',
  'static/escola.svg',
  'static/urna-preparo.svg',
  'static/urna-painel.svg',
  'static/modelo-estudantes.csv',
  'static/modelo-estudantes.xlsx',
  'static/guia-das-seis-urnas.pdf',
];
async function include(dir, extensions) {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    if (
      item.name.startsWith('.') ||
      item.name === 'node_modules' ||
      item.name.endsWith('.test.ts') ||
      item.name === 'Mascot.svelte'
    )
      continue;
    const path = dir + '/' + item.name;
    if (item.isDirectory()) await include(path, extensions);
    else if (item.isFile() && extensions.test(item.name)) files.push(path);
  }
}
await include('src', /\.(?:ts|svelte|css|html|crt|ttf)$|^OFL\.txt$/);
await include('supabase/migrations', /^\d+_[a-z_]+\.sql$/);
for (const path of [
  'src/routes/+page.svelte',
  'src/lib/server/fonts/geist-400.ttf',
  'src/lib/server/fonts/geist-700.ttf',
  'src/lib/server/supabase-ca.crt',
  'supabase/migrations/20261231103652_leitura_historica.sql',
  'supabase/migrations/20261231141956_diagnostico_grupo.sql',
  'src/routes/validacao/grupo/+server.ts',
])
  assert.ok(files.includes(path), path);
const output = await mkdtemp(join(tmpdir(), 'urna-estudantil-'));
for (const path of files) {
  assert.ok((await lstat(path)).isFile());
  const destination = join(output, path);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(path, destination);
}
await mkdir(join(output, '.vercel'));
await writeFile(
  join(output, '.vercel/project.json'),
  JSON.stringify({ projectId, orgId, projectName }),
);
console.log(output);
