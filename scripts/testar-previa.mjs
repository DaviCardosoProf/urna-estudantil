// Ensaio opcional com duas contas exclusivas de teste e duas urnas independentes.
// Executa somente no loopback e na base descartável em memória.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

assert.ok(
  !process.argv.includes('--homologacao'),
  'O ensaio com dados fictícios agora é exclusivamente local.',
);
const field = process.argv.includes('--escola');
const count = field ? 6 : 2;
const evidence =
  process.argv.slice(2).find((s) => !s.startsWith('--')) ||
  (field ? 'test-results/escola' : 'test-results/previa');
const server = createServer();
let origin;
let browser,
  stage = 'Inicialização';

async function setup() {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
  Object.assign(process.env, {
    ORIGIN: origin,
    URNA_STAGE: '',
    URNA_LOCAL: '1',
    URNA_MEMORY: '1',
    URNA_DATABASE_URL: '',
    URNA_SUPABASE_URL: '',
    URNA_SUPABASE_PUBLISHABLE_KEY: '',
  });
  const { handler } = await import('../build/handler.js');
  server.on('request', handler);
  return [1, 2].map(() => ({
    email: 'urna-local-' + randomUUID().replaceAll('-', '') + '@example.test',
    password: randomUUID(),
  }));
}
async function client(width = 1366) {
  const context = await browser.newContext({
    locale: 'pt-BR',
    viewport: { width, height: 850 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  await context.route('**/*', (route) => {
    const req = route.request();
    if (new URL(req.url()).origin !== origin) return route.abort();
    return route.continue();
  });
  async function request(path, options = {}, status = 200) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    const resp = await context.request.fetch(url.href, {
      ...options,
      headers: { origin, accept: 'text/html' },
      maxRedirects: 0,
    });
    assert.equal(resp.status(), status);
    return resp;
  }
  const json = async (path, data) => (await request(path, data ? { method: 'POST', data } : {})).json();
  const form = async (path, fields, status) => request(path, { method: 'POST', form: fields }, status);
  const page = await context.newPage();
  page.setDefaultTimeout(16000);
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({
      path: join(evidence, name + '.png'),
      fullPage: true,
      animations: 'disabled',
      caret: 'hide',
    });
  };
  return { context, request, json, form, page, shot };
}
const step = (s) => {
  stage = s;
  console.log(s);
};
async function exercise() {
  const accounts = await setup();
  await mkdir(evidence, { recursive: true });
  for (const k of ['VERCEL_AUTOMATION_BYPASS_SECRET', 'VERCEL_OIDC_TOKEN']) delete process.env[k];
  browser = await chromium.launch({
    channel: existsSync(chromium.executablePath()) ? undefined : 'msedge',
    args: ['--disable-background-networking', '--disable-sync', '--mute-audio'],
  });
  const admin = await client(),
    outsider = await client(),
    booths = await Promise.all(
      Array.from({ length: count }, (_, i) => client([1366, 390, 1024, 768, 360, 1280][i])),
    );
  if (field) {
    step('Rede, recuperação, câmera simulada e efeitos sonoros em seis navegadores');
    const { equipment } = await import('./equipamentos.mjs');
    await equipment(origin, booths, admin, evidence);
  }
  step('Acesso de dois administradores de teste');
  await admin.page.goto(origin);
  await admin.shot('entrada');
  for (const [i, user] of [admin, outsider].entries()) {
    await user.form(
      '/',
      { mode: 'create', email: accounts[i].email, password: accounts[i].password },
      303,
    );
    const panel = await user.request('/painel');
    assert.ok(
      (await panel.text()).includes('Criar escola'),
      'Use somente administradores de teste sem escolas',
    );
  }
  step('Escola fictícia, duas turmas e duas chapas');
  const update = '/painel?/update';
  await admin.form(update, { action: 'school', name: 'Escola Horizonte · Simulação' });
  const school = (await admin.context.cookies(origin)).find((item) => item.name === 'school')?.value;
  assert.ok(school);
  const roster = '/painel/' + school + '/estudantes';
  const version = (await (await admin.request(roster)).text()).match(/[a-f0-9]{64}/)?.[0];
  assert.ok(version);
  const rows = Array.from({ length: count * 2 }, (_, i) => i + 1).map((i) => ({
    name: 'Estudante de teste ' + i,
    registration: 'HML0' + i,
    call_no: String(i),
    line: i + 1,
    classroom: i % 2 ? '8º A' : '9º B',
  }));
  await admin.json(roster + '/cadastro', {
    version,
    action: { type: 'import', mode: 'partial', deactivate: 0, rows },
  });
  const draft = await admin.form(update, { action: 'draft', school }, 303);
  const path = new URL(draft.headers().location, origin).pathname;
  assert.ok(path.startsWith('/painel/' + school + '/'));
  const actions = path + '/votacao/dados';
  let revision = 1;
  for (const [i, name] of ['Voz Ativa', 'Nova Geração'].entries()) {
    const result = await admin.json(path + '/ajustes', {
      revision,
      action: { type: 'slate', name, number: (i + 1) * 10, approved: true, avatar: 'icon:' + i },
    });
    revision = result.revision;
  }
  const command = (body) => admin.json(actions, body);
  const state = (b) => b.json('/urna/estado', {});
  step('Pareamento e isolamento');
  for (const [index, b] of booths.entries()) {
    const pending = await state(b);
    assert.equal(pending.state, 'new');
    await b.request(actions, {}, 401);
    if (field && index === 0) {
      const { pairByQR } = await import('./equipamentos.mjs');
      await pairByQR(origin, admin, b, actions);
    } else await command({ action: 'pair', label: '', code: pending.code });
    assert.equal((await state(b)).state, 'draft');
  }
  const ready = await command();
  const live = await command({
    action: 'open',
    revision: ready.revision,
    version: ready.ready.version,
  });
  const round = live.round;
  assert.equal(live.phase, 'open');
  assert.equal(live.terminals.length, count);
  assert.equal(live.totals.eligible, count * 2);
  const files = path + '/relatorios/';
  const roll = actions + '?chamada=' + round;
  const partial = actions + '?secao=apuracao';
  for (const page of [actions, roll, partial, roster]) await outsider.request(page, {}, 403);
  await admin.request(files + 'resultado.pdf', {}, 409);
  const paused = await command({ action: 'pause', round, revision: live.revision });
  for (const b of booths) assert.equal((await state(b)).state, 'paused');
  await command({ action: 'resume', round, revision: paused.revision });
  step('Retomada e voto simultâneo pelo navegador');
  if (field) {
    const { interrupt } = await import('./equipamentos.mjs');
    await interrupt(origin, booths);
  } else
    await Promise.all(
      booths.map(async (b, i) => {
        const status = await state(b);
        assert.equal(status.state, 'open');
        assert.ok(!status.scores && !JSON.stringify(status).includes('Estudante de teste'));
        const { page } = b;
        const button = (name) => page.getByRole('button', { name, exact: true });
        await page.goto(origin + '/urna');
        await button('Iniciar votação').click();
        const slate = page.locator('.paper .slate').first();
        await slate.waitFor();
        await b.shot(i ? 'cedula-celular' : 'cedula');
        await slate.click();
        await button('Confirmar').click();
        await page.getByText('Voto registrado', { exact: true }).first().waitFor();
        await page.close();
      }),
    );
  const after = await command();
  assert.deepEqual(after.totals, { eligible: count * 2, present: 0, received: count });
  assert.ok(!after.scores);
  assert.deepEqual(
    (await admin.json(partial)).scores.map((s) => s.votes),
    [count, 0, 0, 0],
  );
  step('Conferência da chamada em separado e apuração');
  const list = (await admin.json(roll)).rows;
  for (const r of list.filter((r) => Number(r.call_no) <= count)) {
    await admin.form(path + '/presencas', {
      round,
      id: r.id,
      present: 'true',
      revision: String(r.revision),
    });
  }
  const current = await command();
  assert.deepEqual(current.totals, { eligible: count * 2, present: count, received: count });
  await admin.page.goto(origin + '/painel');
  await admin.page.getByText('50%', { exact: true }).first().waitFor();
  await admin.shot('painel');
  const closed = await command({ action: 'close', round, revision: current.revision });
  assert.deepEqual(
    closed.tally.scores.map((s) => s.votes),
    [count, 0, 0, 0],
  );
  const archived = await command({
    action: 'settle',
    round,
    operation: 'finish',
    present: count,
    selected: [],
  });
  assert.equal(archived.phase, 'archived');
  assert.ok(archived.reports[0].winner);
  assert.equal(archived.reports[0].winner, closed.tally.scores[0].slate);
  for (const b of booths) assert.equal((await state(b)).state, 'blocked');
  await admin.request(roll, {}, 403);
  step('Histórico, isolamento e downloads em modo de leitura');
  const history = '/painel?escola=' + school + '&secao=historico';
  await admin.page.goto(origin + history);
  const card = admin.page.locator('.archives article');
  await card.getByText('50%', { exact: true }).waitFor();
  await admin.shot('historico');
  await admin.page.setViewportSize({ width: 390, height: 844 });
  await admin.shot('historico-celular');
  await card.getByRole('link', { name: 'Relatórios' }).click();
  const download = async (label, file) => {
    const url = files + file + (file.endsWith('.csv') ? '?turno=' + round : '');
    await outsider.request(url, {}, 403);
    await booths[1].request(url, {}, 401);
    const link = admin.page.getByRole('link', { name: label, exact: true });
    await link.waitFor();
    const [d] = await Promise.all([admin.page.waitForEvent('download'), link.click()]);
    const output = join(evidence, file);
    await d.saveAs(output);
    return readFile(output);
  };
  await admin.page.getByRole('link', { name: 'Baixar resultado em PDF' }).waitFor();
  await admin.shot('relatorios-celular');
  const pdf = await download('Baixar resultado em PDF', 'resultado.pdf');
  assert.equal((await PDFDocument.load(pdf)).getPageCount(), 1);
  const participation = (
    await download('Baixar participação por turma', 'participacao.csv')
  ).toString();
  assert.equal((participation.match(/50,00%/g) ?? []).length, 2);
  const nominal = (await download('Baixar lista de presença', 'presencas.csv')).toString();
  assert.equal(nominal.trim().split('\r\n').length, 1 + 2 * count);
  assert.equal((nominal.match(/"Sim"/g) ?? []).length, count);
  assert.ok(!/Voz Ativa|Nova Geração|cédula|opção|votos/i.test(nominal));
  await admin.page.getByRole('link', { name: 'Consultar lista' }).click();
  await admin.page.getByRole('heading', { name: 'Lista de presença' }).waitFor();
  assert.equal(
    await admin.page.getByRole('button', { name: /Marcar presença|Desfazer presença/ }).count(),
    0,
  );
  await admin.shot('lista-celular');
  for (const user of [admin, outsider]) {
    await user.form('/painel?/logout', {}, 303);
    await user.request(actions, {}, 401);
  }
  step(
    'OK. ' +
      count +
      ' urnas bloqueadas, ' +
      count +
      ' presenças, ' +
      count +
      ' cédulas, PDF e dois CSV conferidos, sessões encerradas.',
  );
}
try {
  await exercise();
} catch (error) {
  console.error(
    'Falha em',
    stage,
    error.name,
    error.code ?? '',
    field ? error.stack?.slice(0, 850) : error.message.split('\n')[0].slice(0, 95),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (server.listening) {
    server.close();
    server.closeAllConnections();
    await (await globalThis.urnaDb)?.close();
  }
}
