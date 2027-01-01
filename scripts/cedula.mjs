// Teste pelo navegador contra a compilação local. O servidor e os bancos são descartáveis.
import { expect } from '@playwright/test';
import { join } from 'node:path';

const names = ['Voz Ativa', 'Nova Geração', 'Raízes', 'Novo Dia', 'Inspira'];
const button = (page, name) => page.getByRole('button', { name, exact: true });
const title = (page, name) => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
const cards = (page) => page.locator('.paper .slate');
const audioCount = (page) => page.evaluate(() => window.sounds);
const resize = (page, width, height) => page.setViewportSize({ width, height });

async function inspectGrid(page, count, columns) {
  await expect(cards(page)).toHaveCount(count);
  await expect(page.locator('.paper .options button')).toHaveText(['Em branco', 'Nulo']);
  await page.evaluate(() => document.fonts.ready);
  const sizes = await cards(page).evaluateAll((elements) =>
    elements.map((el) => {
      const { width, height, x, y } = el.getBoundingClientRect();
      return {
        width,
        height,
        x,
        y,
        clipped: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
      };
    }),
  );
  const first = sizes[0];
  for (const card of sizes) {
    expect(card.clipped).toBe(false);
    expect(Math.abs(card.width - first.width)).toBeLessThan(1);
    expect(Math.abs(card.height - first.height)).toBeLessThan(1);
  }
  expect(sizes.filter((r) => r.y === first.y)).toHaveLength(columns);
  const lastLine = sizes.filter((r) => r.y === sizes.at(-1).y);
  const center = (items) => (items[0].x + items.at(-1).x + items.at(-1).width) / 2;
  expect(Math.abs(center(lastLine) - center(sizes.slice(0, columns)))).toBeLessThan(1);
  expect(
    await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll('dialog[open],.paper,.paper strong'),
      ].every((el) => el.scrollWidth <= el.clientWidth + 1),
    ),
  ).toBe(true);
}

export async function testBallot(browser, origin, owner, output) {
  const errors = [];
  async function browse(user, scale = 1) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: scale,
      locale: 'pt-BR',
      hasTouch: true,
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    });
    await context.route('**/*', (r) =>
      new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
    );
    if (user)
      await context.addCookies(
        [...user.cookies].map(([name, value]) => ({ name, value, url: origin })),
      );
    // Conta somente o início dos efeitos Web Audio. A saída do navegador fica silenciada.
    await context.addInitScript(() => {
      window.sounds = 0;
      window.longSignals = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.sounds++;
        if (this.buffer?.duration > 0.8) window.longSignals++;
        return start.apply(this, args);
      };
    });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    page.on('pageerror', (err) => errors.push(err.message));
    return page;
  }
  async function shot(page, name) {
    await page.mouse.move(1, 1);
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo(0, 0);
    });
    await page.screenshot({
      path: join(output, name + '.png'),
      fullPage: name !== 'zoom-200',
      animations: 'disabled',
    });
    console.log(name);
  }
  let admin = await browse(owner);
  const school = owner.cookies.get('school');
  const path = await owner.form('/painel?/update', { action: 'draft', school }, 303);
  const update = path + '/ajustes';
  let draft = await owner.call(update);
  const adjust = async (action) => {
    draft = await owner.call(update, { revision: draft.revision, action });
  };
  const paper = async () => {
    await admin.goto(origin + path + '?secao=chapas', { waitUntil: 'networkidle' });
    await button(admin, 'Ver cédula').click();
    await expect(admin.getByRole('dialog')).toBeVisible();
    await expect(admin.getByRole('dialog').getByRole('combobox')).toHaveCount(0);
  };
  const add = async (i) =>
    adjust({
      type: 'slate',
      approved: true,
      name: names[i],
      number: 10 * (i + 1),
      avatar: 'icon:' + [0, 1, 4, 5, 8][i],
    });
  await add(0);
  await paper();
  await inspectGrid(admin, 1, 1);
  await shot(admin, 'chapa-unica');
  await adjust({ type: 'rules', rules: { ...draft.rules, single: 'approval' } });
  await paper();
  await title(admin, 'Você aprova a chapa Voz Ativa?');
  await inspectGrid(admin, 2, 2);
  await shot(admin, 'aprovacao');
  await button(admin, 'Rejeito').tap();
  await expect(admin.locator('.chosen')).toContainText('Rejeito');
  await expect(admin.locator('.chosen')).toContainText('Voz Ativa');
  await button(admin, 'Corrigir').tap();
  await button(admin, 'Aprovo').tap();
  await button(admin, 'Confirmar').tap();
  await title(admin, 'Simulação concluída');
  await button(admin, 'Simular novamente').click();
  await title(admin, 'Você aprova a chapa Voz Ativa?');
  expect(await audioCount(admin)).toBe(0);
  for (let n = 2; n <= 5; n++) {
    await add(n - 1);
    await paper();
    await title(admin, 'Escolha sua chapa');
    await expect(cards(admin).locator('strong')).toHaveText(names.slice(0, n));
    for (const [w, h] of [
      [1280, 820],
      [390, 844],
      [320, 640],
    ]) {
      await resize(admin, w, h);
      await inspectGrid(admin, n, w > 600 && (n === 3 || n === 5) ? 3 : 2);
      await shot(admin, 'previa-' + n + '-' + w);
    }
    await cards(admin).last().tap();
    await expect(admin.locator('.chosen strong')).toHaveText(names[n - 1]);
    await button(admin, 'Corrigir').tap();
    await expect(cards(admin).last()).toBeFocused();
  }
  // Zoom de página simulado em uma área física de 1024 × 768.
  await admin.context().close();
  admin = await browse(owner, 2);
  await resize(admin, 512, 384);
  const long = 'Movimento Estudantil pela Cultura e pela Participação de Todos na Escola';
  const first = draft.slates[0];
  const logo = await admin.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 240;
    const draw = canvas.getContext('2d');
    draw.fillStyle = '#5250d9';
    draw.fillRect(0, 0, 240, 240);
    draw.fillStyle = 'white';
    draw.font = 'bold 88px sans-serif';
    draw.fillText('VA', 55, 149);
    return canvas.toDataURL('image/png');
  });
  await adjust({ type: 'slate', ...first, name: long, avatar: logo });
  await paper();
  await inspectGrid(admin, 5, 2);
  await expect(cards(admin).first().locator('strong')).toHaveText(long);
  const logoSize = await cards(admin).first().locator('img').boundingBox();
  const badgeSize = await cards(admin).nth(1).locator('.seal').boundingBox();
  expect(Math.abs(logoSize.height - badgeSize.height)).toBeLessThan(1);
  await shot(admin, 'zoom-200');
  await cards(admin).first().tap();
  await expect(admin.locator('.chosen strong')).toHaveText(long);
  await button(admin, 'Corrigir').tap();
  await button(admin, 'Nulo').tap();
  await expect(admin.locator('.chosen strong')).toHaveText('Nulo');
  await button(admin, 'Corrigir').tap();
  await button(admin, 'Em branco').tap();
  await button(admin, 'Confirmar').tap();
  await title(admin, 'Simulação concluída');
  expect(await audioCount(admin)).toBe(0);
  await adjust({ type: 'slate', ...first, name: 'A'.repeat(80) });
  await paper();
  await resize(admin, 320, 568);
  await inspectGrid(admin, 5, 2);
  await adjust({ type: 'slate', ...first });
  await admin.context().close();

  // Navegador sem a sessão administrativa. Autorização de verdade, só nesta eleição.
  const kiosk = await browse();
  await kiosk.goto(origin + '/urna');
  const code = (await kiosk.locator('.code').innerText()).replace(/\s/g, '');
  const actions = path + '/votacao/dados';
  const paired = await owner.call(actions, { action: 'pair', label: 'Biblioteca', code });
  await title(kiosk, 'Aguardando abertura');
  const opened = await owner.call(actions, {
    action: 'open',
    revision: paired.revision,
    version: paired.ready.version,
  });
  await title(kiosk, 'Urna disponível');
  await shot(kiosk, 'inicio');
  await button(kiosk, 'Iniciar votação').tap();
  await title(kiosk, 'Escolha sua chapa');
  expect(await audioCount(kiosk)).toBe(1);
  for (const [w, h] of [
    [1280, 800],
    [1024, 650],
    [740, 380],
    [640, 360],
    [568, 320],
    [390, 740],
    [320, 568],
  ]) {
    await resize(kiosk, w, h);
    await inspectGrid(kiosk, 5, w >= 568 ? 3 : 2);
    const bounds = await kiosk.locator('.slates').boundingBox();
    expect(bounds.width).toBeGreaterThan(Math.min(w * 0.85, 790));
    expect(await kiosk.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(
      h + 1,
    );
    await expect(button(kiosk, 'Cancelar voto')).toBeInViewport({ ratio: 1 });
    await shot(kiosk, 'urna-' + w);
  }
  await resize(kiosk, 1280, 800);
  await cards(kiosk).nth(1).tap();
  await title(kiosk, 'Confira seu voto');
  await expect(kiosk.locator('.chosen strong')).toHaveText('Nova Geração');
  expect(await audioCount(kiosk)).toBe(2);
  await shot(kiosk, 'conferencia');
  await button(kiosk, 'Corrigir').tap();
  expect(await audioCount(kiosk)).toBe(3);
  await button(kiosk, 'Em branco').tap();
  await expect(kiosk.locator('.chosen strong')).toHaveText('Em branco');
  await kiosk.context().setOffline(true);
  await expect(button(kiosk, 'Confirmar')).toBeDisabled();
  await kiosk.context().setOffline(false);
  await expect(button(kiosk, 'Confirmar')).toBeEnabled();
  await button(kiosk, 'Corrigir').tap();
  await button(kiosk, 'Cancelar voto').tap();
  await title(kiosk, 'Urna disponível');
  expect((await owner.call(actions)).totals.received).toBe(0);
  await button(kiosk, 'Iniciar votação').tap();
  await cards(kiosk).first().tap();
  const paused = await owner.call(actions, {
    action: 'pause',
    revision: opened.revision,
    round: opened.round,
  });
  await title(kiosk, 'Votação pausada');
  await expect(kiosk.locator('.chosen')).toHaveCount(0);
  await owner.call(actions, { action: 'resume', revision: paused.revision, round: paused.round });
  await title(kiosk, 'Urna disponível');
  await button(kiosk, 'Iniciar votação').click();
  await title(kiosk, 'Escolha sua chapa');
  await kiosk.keyboard.press('Tab');
  await expect(cards(kiosk).first()).toBeFocused();
  await kiosk.keyboard.press('Enter');
  await title(kiosk, 'Confira seu voto');
  await kiosk.keyboard.press('Tab');
  await expect(button(kiosk, 'Corrigir')).toBeFocused();
  await kiosk.keyboard.press('Tab');
  await expect(button(kiosk, 'Confirmar')).toBeFocused();
  expect(await kiosk.evaluate(() => window.longSignals)).toBe(0);
  const before = await audioCount(kiosk);
  await kiosk.keyboard.press('Enter');
  await title(kiosk, 'Voto registrado');
  expect(await audioCount(kiosk)).toBe(before + 1);
  expect(await kiosk.evaluate(() => window.longSignals)).toBe(1);
  await expect(kiosk.locator('main')).not.toContainText('Voz Ativa');
  await shot(kiosk, 'registrado');
  expect((await owner.call(actions)).totals).toMatchObject({ received: 1, present: 0 });
  await button(kiosk, 'Iniciar votação').waitFor({ timeout: 12000 });
  await expect(button(kiosk, 'Iniciar votação')).toBeEnabled();
  await expect(kiosk.locator('.chosen')).toHaveCount(0);
  await kiosk.context().close();

  const simulator = await browse();
  await simulator.goto(origin + '/urna/teste', { waitUntil: 'networkidle' });
  await simulator.getByLabel('Simular perda da resposta ao confirmar').first().check();
  await button(simulator, 'Abrir urna da Escola Horizonte').click();
  await title(simulator, 'Urna disponível');
  await button(simulator, 'Silenciar efeitos sonoros').click();
  await simulator.reload({ waitUntil: 'networkidle' });
  await expect(button(simulator, 'Ativar efeitos sonoros')).toBeVisible();
  const requests = [];
  simulator.on('request', (req) => {
    if (req.url().endsWith('/sol/voto')) requests.push(req.postDataJSON().action);
  });
  await button(simulator, 'Iniciar votação').click();
  await inspectGrid(simulator, 2, 2);
  await shot(simulator, 'duas-chapas');
  await button(simulator, 'Nulo').click();
  await button(simulator, 'Confirmar').click();
  await title(simulator, 'Confirmação pendente');
  await expect(simulator.locator('main')).not.toContainText('Nulo');
  await shot(simulator, 'recuperacao');
  await title(simulator, 'Voto registrado');
  expect(requests).toEqual(['start', 'cast', 'status']);
  expect(await audioCount(simulator)).toBe(0);
  const { db, examples } = await globalThis.urnaDemo;
  const rows = await db.transaction((q) =>
    q('select count(*)::int as count from urna.ballots where round_id=$1', [examples[0].round]),
  );
  expect(rows[0].count).toBe(1);
  expect(
    await simulator.evaluate(() =>
      Object.keys(sessionStorage).some((k) => k.startsWith('urna-pending-')),
    ),
  ).toBe(false);
  await simulator.getByRole('link', { name: 'Voltar à simulação' }).click();
  await simulator.getByLabel('Simular perda da resposta ao confirmar').last().check();
  await button(simulator, 'Abrir urna da Escola Mar Azul').click();
  await simulator.waitForLoadState('networkidle');
  await resize(simulator, 390, 844);
  await button(simulator, 'Iniciar votação').tap();
  await inspectGrid(simulator, 5, 2);
  await button(simulator, 'Ativar efeitos sonoros').tap();
  expect(await audioCount(simulator)).toBe(1);
  await shot(simulator, 'simulador-celular');
  await button(simulator, 'Cancelar voto').click();
  await title(simulator, 'Urna disponível');
  await button(simulator, 'Iniciar votação').tap();
  await button(simulator, 'Em branco').tap();
  await button(simulator, 'Confirmar').tap();
  await title(simulator, 'Confirmação pendente');
  expect(await simulator.evaluate(() => window.longSignals)).toBe(0);
  await title(simulator, 'Voto registrado');
  expect(await simulator.evaluate(() => window.longSignals)).toBe(1);
  await simulator.context().close();
  expect(errors).toEqual([]);
}
