// Percurso de referência. A escola, as sessões e os votos existem só neste processo.
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { client, memory, email, password } from './escolas.mjs';

const visit = process.argv.includes('--visitar');
const ballot = process.argv.includes('--cedula');
const preparation = process.argv.includes('--preparacao');
const output =
  process.argv.slice(2).find((arg) => !arg.startsWith('--')) ||
  (ballot ? 'test-results/cedula' : preparation ? 'test-results/preparacao' : 'test-results/painel');
const server = createServer();
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
Object.assign(process.env, {
  ORIGIN: origin,
  URNA_STAGE: '',
  URNA_LOCAL: '1',
  URNA_MEMORY: '1',
  URNA_DATABASE_URL: '',
  URNA_SUPABASE_URL: '',
  URNA_SUPABASE_PUBLISHABLE_KEY: '',
});
async function prepare() {
  const owner = client();
  await owner.form('/', { mode: 'create', email, password }, 303);
  const update = '/painel?/update';
  await owner.form(update, { action: 'school', name: 'Escola Mar Azul' });
  if (preparation) return { owner };
  const other = owner.cookies.get('school');
  await owner.form(update, { action: 'school', name: 'Escola Horizonte' });
  const school = owner.cookies.get('school');
  const roster = '/painel/' + school + '/estudantes';
  const version = (await owner.call(roster)).match(/[a-f0-9]{64}/)[0];
  const rows = Array.from({ length: 48 }, (_, i) => ({
    name: i >= 46 ? 'Érica Gonçalves' : 'Estudante ' + String(i + 1).padStart(2, '0'),
    registration: 'RA' + String(i + 1).padStart(4, '0'),
    line: i + 2,
    call_no: String((i % 12) + 1),
    classroom: ['6º A', '7º B', '8º A', '9º B'][Math.floor(i / 12)],
  }));
  await owner.call(roster + '/cadastro', {
    version,
    action: { type: 'import', mode: 'partial', deactivate: 0, rows },
  });
  if (ballot) return { owner };
  async function create(year) {
    const path = await owner.form(update, { action: 'draft', school }, 303);
    await owner.call(path + '/ajustes', {
      revision: 1,
      action: { type: 'identity', title: 'Grêmio Estudantil ' + year, year },
    });
    return path;
  }
  async function startDemo(year) {
    const path = await create(year),
      election = path.split('/').at(-1);
    for (const [i, name] of ['Voz Ativa', 'Nova Geração'].entries()) {
      await owner.call(path + '/ajustes', {
        revision: 2 + i,
        action: { type: 'slate', name, number: 10 * (i + 1), approved: true, avatar: 'icon:' + i },
      });
    }
    const booth = client();
    const pending = await booth.call('/urna/estado', {});
    const actions = path + '/votacao/dados';
    await owner.call(actions, { action: 'pair', label: 'Biblioteca', code: pending.code });
    const second = client();
    const extra = await second.call('/urna/estado', {});
    await owner.call(actions, { action: 'pair', label: 'Laboratório', code: extra.code });
    const ready = await owner.call(actions);
    let opened = await owner.call(actions, {
      action: 'open',
      revision: ready.revision,
      version: ready.ready.version,
    });
    if (process.argv.includes('--turnos')) {
      await owner.call(actions, { action: 'close', revision: opened.revision, round: opened.round });
      opened = await owner.call(actions, {
        action: 'settle',
        operation: 'advance',
        round: opened.round,
        selected: [],
        present: 0,
      });
    }
    const { round } = opened;
    const list = (await owner.call(actions + '?chamada=' + round)).rows;
    const db = await memory();
    for (let i = 0; i < 30; i++) {
      await db.transaction((q) =>
        q(
          'update urna.voting_devices set ready_at=clock_timestamp() where school_id=$1 and election_id=$2',
          [school, election],
        ),
      );
      const args = { school, election, round };
      const { session, choices } = await booth.call('/urna/voto', {
        ...args,
        command: { action: 'start' },
      });
      const choice = choices[i < 17 ? 0 : i < 27 ? 1 : i < 29 ? 2 : 3].id;
      await booth.call('/urna/voto', { ...args, command: { action: 'cast', session, choice } });
      await owner.form(path + '/presencas', {
        round,
        id: list[i].id,
        revision: String(list[i].revision),
        present: 'true',
      });
    }
    return { path, election, booth, second, actions, round };
  }
  if (visit) {
    const previous = await startDemo(2025);
    const current = await owner.call(previous.actions);
    await owner.call(previous.actions, {
      action: 'close',
      revision: current.revision,
      round: previous.round,
    });
    await owner.call(previous.actions, {
      action: 'settle',
      operation: 'finish',
      round: previous.round,
      selected: [],
      present: 30,
    });
  }
  const { path, election, booth, second, actions } = await startDemo(2026);
  const draft = await create(2027);
  await booth.call('/urna/estado', {});
  await second.call('/urna/estado', {});
  const html = await owner.call('/painel');
  expect(html).not.toMatch(/Estudante 01|Voz Ativa|Nova Geração|RA0001|scores:/);
  const stranger = client();
  await stranger.form('/', { mode: 'create', email: 'outra@example.test', password }, 303);
  await stranger.call('/painel?escola=' + school + '&eleicao=' + election, undefined, 403);
  await owner.call('/painel?escola=' + other + '&eleicao=' + election, undefined, 403);
  return { owner, path, draft, actions, booth, second };
}

async function exercise(browser, { owner, path, draft, actions, booth, second }) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'pt-BR',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    hasTouch: true,
  });
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  await context.addCookies([...owner.cookies].map(([name, value]) => ({ name, value, url: origin })));
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on('pageerror', (err) => {
    errors.push(err.message);
    console.error(err.message);
  });
  const nav = (name) => page.getByRole('navigation').getByRole('link', { name, exact: true });
  const button = (name) => page.getByRole('button', { name });
  const heading = (name) =>
    expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible();
  const shot = async (name) => {
    if (preparation) await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: join(output, name + '.png'),
      fullPage: true,
      animations: 'disabled',
      caret: 'hide',
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(
      page.viewportSize().width,
    );
    console.log(name);
  };
  await page.goto(origin + '/painel', { waitUntil: 'networkidle' });
  if (preparation) {
    const { testPreparation } = await import('./preparacao.mjs');
    await testPreparation({ owner, page, nav, heading, shot, output });
    expect(errors).toEqual([]);
    await context.close();
    return;
  }
  await heading('Grêmio Estudantil 2026');
  await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(12);
  await expect(page.getByText('62,5%')).toBeVisible();
  await expect(page.locator('.metric strong')).toHaveText(['48', '30', '30']);
  await shot('visao-geral');
  await page.setViewportSize({ width: 1024, height: 646 });
  await shot('notebook');
  await page.getByRole('link', { name: 'Acompanhar' }).click();
  await button('Pausar').click();
  await heading('Votação pausada');
  for (const client of [booth, second])
    expect((await client.call('/urna/estado', {})).state).toBe('paused');
  await expect(page.locator('.edition b')).toContainText('Pausada');
  await expect(page.locator('.meter strong')).toHaveText('62,5%');
  const picker = page.getByRole('combobox', { name: 'Selecionar eleição' });
  await picker.selectOption(draft.split('/').at(-1));
  await heading('Grêmio Estudantil 2027');
  await shot('rascunho');
  await page.getByRole('link', { name: 'Cadastrar chapa', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await heading('Chapas');
  await expect(page).toHaveURL(origin + draft + '?secao=chapas');
  const width = () => page.locator('.stage').evaluate((el) => el.clientWidth);
  const expanded = await width();
  await button('Recolher menu').click();
  await expect.poll(width).toBeGreaterThan(expanded + 100);
  await nav('Eleitores').focus();
  await expect(page.locator('.tip')).toHaveText('Eleitores');
  await page.keyboard.press('Enter');
  await heading('Eleitores');
  await page.reload({ waitUntil: 'networkidle' });
  await expect(button('Expandir menu')).toBeVisible();
  await heading('Eleitores');
  await page.goBack();
  await heading('Chapas');
  await nav('Visão geral').click();
  await heading('Grêmio Estudantil 2026');
  await expect(page.getByText('Votação pausada')).toBeVisible();
  await expect(nav('Urnas')).toHaveAttribute('href', path + '/votacao?secao=urnas');
  expect(await width()).toBeGreaterThan(expanded + 100);
  await shot('recolhido');
  await button('Expandir menu').click();
  for (const [item, title] of [
    ['Estudantes', 'Estudantes'],
    ['Eleições', 'Eleições'],
    ['Histórico', 'Histórico'],
    ['Configurações', 'Configurações'],
    ['Eleitores', 'Eleitores'],
    ['Chapas', 'Chapas'],
    ['Turnos', 'Votação pausada'],
    ['Urnas', 'Urnas'],
    ['Chamada', 'Chamada'],
    ['Parciais', 'Parciais'],
    ['Relatórios', 'Relatórios'],
  ]) {
    await nav(item).click();
    if (item === 'Estudantes') await expect(page.locator('h1')).toHaveText('Estudantes');
    else await heading(title);
    await expect(nav(item)).toHaveAttribute('aria-current', 'page');
    if (item === 'Chamada' || item === 'Eleitores') {
      await expect(page.getByText('Estudante 01', { exact: true })).toBeVisible();
      if (item === 'Eleitores') await expect(button(/Desfazer presença/)).toHaveCount(0);
    }
    if (item === 'Parciais') {
      await expect(page.getByText(/10 · Voz Ativa/)).toBeVisible();
      await expect(page.locator('.score b')).toHaveText(['17', '10', '2', '1']);
      await shot('parciais');
      await page.getByRole('link', { name: 'Ocultar placar' }).click();
      await expect(page.locator('main')).not.toContainText('Voz Ativa');
      await expect(page.locator('.score')).toHaveCount(0);
    }
    if (item === 'Relatórios') {
      await expect(page.getByText('62,5%')).toBeVisible();
      await shot('relatorios');
    }
    if (item === 'Configurações' || item === 'Turnos')
      await shot(item === 'Turnos' ? 'turnos' : 'configuracoes');
  }
  await nav('Visão geral').click();
  // O título da eleição também aparece em Relatórios. Espere a mudança de seção.
  await expect(nav('Visão geral')).toHaveAttribute('aria-current', 'page');
  await heading('Visão geral');
  await heading('Grêmio Estudantil 2026');
  await button(/Trocar escola/).click();
  await button('Escola Mar Azul').click();
  await heading('Prepare a primeira eleição');
  await expect(page.getByText('62,5%')).toHaveCount(0);
  await expect(page.getByText(/Grêmio Estudantil 2026/)).toHaveCount(0);
  await shot('outra-escola');
  await nav('Configurações').click();
  await page.getByLabel('Nome da escola').fill('Escola do Mar');
  await button(/^Salvar$/).click();
  await expect(button(/Trocar escola, Escola do Mar/)).toBeVisible();
  await nav('Visão geral').click();
  await button('Nova eleição').click();
  await button('Cadastrar chapa').waitFor();
  await nav('Visão geral').click();
  await page.getByRole('link', { name: 'Cadastrar chapa', exact: true }).waitFor();
  await nav('Eleições').click();
  await button('Nova eleição').click();
  await button('Cadastrar chapa').waitFor();
  await nav('Visão geral').click();
  await heading('Escolha a eleição');
  await shot('escolher-eleicao');
  await button(/Trocar escola/).click();
  await button('Escola Horizonte').click();
  await heading('Grêmio Estudantil 2026');
  await expect(page.getByText('Votação pausada')).toBeVisible();
  await nav('Turnos').click();
  await button('Retomar').click();
  await heading('Votação aberta');
  await booth.call('/urna/estado', {});
  await nav('Visão geral').click();
  await heading('Grêmio Estudantil 2026');
  for (const width of [390, 320, 768, 801]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await shot('painel-' + width);
    if (width > 800) continue;
    await button('Abrir menu').tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    await shot('menu-' + width);
    await nav('Chamada').tap();
    await heading('Chamada');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Estudante 01', { exact: true })).toBeVisible();
    await shot('chamada-' + width);
    await button('Abrir menu').tap();
    await page.keyboard.press('Escape');
    await expect(button('Abrir menu')).toBeFocused();
    await button('Abrir menu').tap();
    await nav('Visão geral').tap();
    await heading('Grêmio Estudantil 2026');
  }
  await page.setViewportSize({ width: 1300, height: 800 });
  const { testResults } = await import('./apuracao.mjs');
  await testResults({ page, nav, button, heading, shot, owner, actions, booth, second });
  const { testReports } = await import('./relatorios.mjs');
  await testReports({ page, nav, heading, owner, actions, output, shot });
  expect(errors).toEqual([]);
  await context.close();
}
let browser;
try {
  const { handler } = await import('../build/handler.js');
  server.on('request', handler);
  const school = await prepare();
  if (visit) {
    console.log('Prévia com dados fictícios', origin + '/?acesso=entrar', email, password);
    // O cliente de teste continua representando as duas urnas durante a visita.
    const heartbeat = setInterval(async () => {
      try {
        const state = await school.booth.call('/urna/estado', {});
        const second = await school.second.call('/urna/estado', {});
        if (state.state === 'blocked' && second.state === 'blocked') clearInterval(heartbeat);
      } catch {
        clearInterval(heartbeat);
      }
    }, 10000);
    try {
      await once(process, 'SIGINT');
    } finally {
      clearInterval(heartbeat);
    }
  } else {
    const edge = process.platform === 'win32' && !existsSync(chromium.executablePath());
    browser = await chromium.launch({
      channel: edge ? 'msedge' : undefined,
      args: ['--disable-background-networking', '--disable-sync', '--mute-audio'],
    });
    if (ballot) {
      const { testBallot } = await import('./cedula.mjs');
      await testBallot(browser, origin, school.owner, output);
      console.log('Prévia, urna, simulador e recuperação de voto OK');
    } else {
      await exercise(browser, school);
      console.log(
        preparation
          ? 'Cadastro, importação, preparação e congelamento OK'
          : 'Painel, teclado, toque, contextos e isolamento OK',
      );
    }
  }
} finally {
  await browser?.close();
  server.close();
  server.closeAllConnections();
  await (await globalThis.urnaDb)?.close();
  await (await globalThis.urnaDemo)?.db.close();
}
