// Executa apenas dados sintéticos em uma porta de loopback e um banco novo em memória.
import { reportHtml } from './relatorio.mjs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { platform, arch } from 'node:os';
import assert from 'node:assert/strict';
import { client, email, makeSchool, memory, password } from './escolas.mjs';
import { PGlite } from '@electric-sql/pglite';
import { checkedDatabase } from '../src/lib/server/embedded.ts';

const interactive = process.argv.includes('--painel');
const before = new URL('../.urna-anterior/handler.js', import.meta.url);
const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const samples = new Map();
async function measure(name, fn) {
  const started = performance.now();
  const result = await fn();
  if (name) {
    if (!samples.has(name)) samples.set(name, []);
    samples.get(name).push(performance.now() - started);
  }
  return result;
}
function summary(values) {
  const v = values.slice().sort((a, b) => a - b),
    n = v.length;
  return {
    amostras: n,
    medianaMs: +((v[(n - 1) >> 1] + v[n >> 1]) / 2).toFixed(3),
    p95Ms: +v[Math.ceil(0.95 * n) - 1].toFixed(3),
  };
}

let handler,
  blocked = true,
  lag = 0;
const server = createServer((req, res) => {
  if (blocked) {
    res.writeHead(503);
    res.end('Em conferência');
    return;
  }
  // Falha na camada HTTP do teste. A aplicação não contém esses pontos de injeção.
  if (!interactive && req.url === '/urna/voto') {
    if (req.headers['x-ensaio'] === 'lento') {
      const ms = [60, 120, 180, 240][lag++ % 4];
      setTimeout(() => handler(req, res), ms);
      return;
    }
    if (req.headers['x-ensaio'] === 'antes') {
      req.socket.destroy();
      return;
    }
    if (req.headers['x-ensaio'] === 'depois') {
      res.write = () => true;
      res.end = () => {
        req.socket.destroy();
        return res;
      };
    }
  }
  handler(req, res);
});

async function restore(a, session) {
  const db = await memory();
  // O turno precisa estar pausado antes de tirar a cópia.
  assert.equal((await a.current()).phase, 'paused');
  const proof = async (instance) =>
    instance.transaction((q) =>
      q(`
   select r.school_id,r.election_id,r.id,r.received,r.phase,r.revision,r.eligible,
    (select count(*) from urna.attendance where round_id=r.id and present) presences,
    (select jsonb_agg(jsonb_build_array(c.id,c.label,(select count(*) from urna.ballots where round_id=r.id and choice_id=c.id)) order by c.position)
       from urna.round_choices c where c.round_id=r.id) tallies
   from urna.voting_rounds r order by r.id`),
    );
  blocked = true;
  const expected = await proof(db);
  const blob = await db.snapshot();
  assert.ok(blob.size > 0);
  await db.close();
  delete globalThis.urnaDb;
  const restored = await checkedDatabase(new PGlite({ loadDataDir: blob }), true);
  globalThis.urnaDb = Promise.resolve(restored);
  async function release(reference) {
    assert.deepEqual(await proof(restored), reference);
    blocked = false;
  }
  // Uma referência desatualizada não pode liberar o servidor.
  await assert.rejects(release(expected.slice(1)), { code: 'ERR_ASSERTION' });
  await a.owner.call(a.actions, undefined, 503);
  assert.equal(blocked, true);
  const candidate = handler;
  const check = async () => {
    assert.equal((await a.current()).phase, 'paused');
    assert.equal((await a.state(a.devices[0])).state, 'paused');
    assert.deepEqual(await a.vote(a.devices[0], { action: 'status', session }), { recorded: true });
    assert.deepEqual(await proof(restored), expected);
  };
  const rollback = existsSync(before);
  if (rollback) {
    handler = (await import(before.href)).handler;
    assert.notEqual(handler, candidate);
    await release(expected);
    await check();
    blocked = true;
    handler = candidate;
  }
  await release(expected);
  await check();
  return {
    bytes: blob.size,
    cedulas: expected.reduce((sum, row) => sum + row.received, 0),
    bloqueio: true,
    retornoAnterior: rollback,
  };
}

async function run() {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  Object.assign(process.env, {
    ORIGIN: 'http://127.0.0.1:' + server.address().port,
    URNA_MEMORY: '1',
    URNA_LOCAL: '1',
    BODY_SIZE_LIMIT: '4M',
    URNA_DATABASE_URL: '',
    URNA_SUPABASE_URL: '',
    URNA_SUPABASE_PUBLISHABLE_KEY: '',
  });
  handler = (await import('../build/handler.js')).handler;
  blocked = false;
  await client().call('/urna/estado', {});
  const db = await memory();
  assert.ok(db.snapshot, 'O ensaio requer uma compilação atual em memória.');
  // O primeiro acesso criou apenas um código descartável de pareamento.
  for (const table of [
    'local_auth.users',
    'urna.schools',
    'urna.students',
    'urna.elections',
    'urna.voting_devices',
    'urna.voting_rounds',
    'urna.ballots',
    'urna.attendance',
    'urna.import_formats',
  ]) {
    assert.deepEqual(await db.transaction((q) => q('select 1 from ' + table + ' limit 1')), []);
  }
  console.log('Instalação limpa. Preparando a escola com 800 estudantes.');
  const a = await makeSchool(true, measure);
  if (interactive) {
    console.log('Painel fictício isolado em ' + process.env.ORIGIN);
    console.log('Conta descartável ' + email + ' / ' + password);
    console.log('Votação ' + process.env.ORIGIN + a.path + '/votacao');
    console.log('Encerre com Ctrl+C. O ensaio desaparecerá.');
    await once(process, 'SIGINT');
    return;
  }
  const b = await makeSchool(false, measure);
  const { exercise } = await import('./percurso.mjs');
  const result = await exercise(a, b, measure, restore);
  const { recover } = await import('./ensaiar-recuperacao.mjs');
  await recover(await memory(), process.argv.includes('--postgres'));
  const report = {
    versao: version,
    data: new Date().toISOString(),
    ambiente: platform() + ' ' + arch() + ' · Node ' + process.version + ' · HTTP local · PGlite',
    ...result,
    tempos: Object.fromEntries([...samples].map(([key, values]) => [key, summary(values)])),
  };
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/ensaio.json', JSON.stringify(report, null, 2) + '\n');
  writeFileSync('test-results/ensaio.html', reportHtml(report));
  console.table(report.tempos);
  console.log('Eleição conferida. Evidências em test-results/ensaio.html e test-results/ensaio.json.');
  if (!report.restauracao.retornoAnterior)
    console.warn('Compilação anterior ausente. Retorno de versão pendente.');
}
try {
  await run();
} finally {
  blocked = true;
  server.close();
  server.closeAllConnections();
  await (await globalThis.urnaDb)?.close();
}
