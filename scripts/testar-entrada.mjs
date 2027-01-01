// Prévia compilada em uma porta efêmera, sem acesso à rede externa ou ao banco da escola.
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';

const server = createServer();
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
Object.assign(process.env, {
  ORIGIN: origin,
  URNA_LOCAL: '1',
  URNA_MEMORY: '1',
  URNA_STAGE: '',
  URNA_DATABASE_URL: '',
  URNA_SUPABASE_URL: '',
  URNA_SUPABASE_PUBLISHABLE_KEY: '',
});
const output = process.argv[2] || 'test-results/entrada';
const errors = [];

async function capture(page, name) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize().width,
  );
  await page.screenshot({
    path: join(output, name + '.png'),
    fullPage: true,
    animations: 'disabled',
    caret: 'hide',
  });
}

async function visit(browser, mobile) {
  const suffix = mobile ? '-celular' : '';
  const context = await browser.newContext({
    locale: 'pt-BR',
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => errors.push(error.message));
  const link = (name) => page.getByRole('link', { name });
  const admin = link(/^(Administração|Abrir painel)$/);
  const urn = link(/Entrar na urna/);
  const activate = async (target) => {
    if (mobile) return target.tap();
    // Percorre a ordem real de tabulação antes de acionar o cartão.
    for (let i = 0; i < 10 && !(await target.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(target).toBeFocused();
    await page.keyboard.press('Enter');
  };
  const home = () => page.goto(origin, { waitUntil: 'networkidle' });
  await home();
  await expect(link('Simular votação')).toHaveAttribute('href', '/urna/teste');
  await capture(page, 'entrada' + suffix);
  await expect(link('Testar equipamento')).toHaveAttribute('href', '/validacao');
  if (!mobile) {
    await expect(link('Testar equipamento')).toHaveText('Testar equipamento', { useInnerText: true });
  }
  const button = (name) => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog');
  await expect(page.locator('main img')).toHaveJSProperty('complete', true);
  expect(
    await page.evaluate(() =>
      performance.getEntriesByType('resource').some((r) => r.name.includes('/guia/')),
    ),
  ).toBe(false);
  await activate(button('Como usar'));
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(origin + '/#como-usar');
  const slide = async (n, count) => {
    await expect(dialog.getByText('Etapa ' + n + ' de ' + count, { exact: true })).toBeVisible();
    await expect.poll(() => dialog.locator('img').evaluate((el) => el.naturalWidth)).toBeGreaterThan(0);
  };
  await slide(1, 4);
  await capture(page, 'como-votar' + suffix);
  await button('Ampliar imagem').click();
  await expect(button('Reduzir imagem')).toBeVisible();
  const centerOffset = await dialog.locator('img').evaluate((image) => {
    const rect = image.getBoundingClientRect();
    return Math.abs(rect.x + rect.width / 2 - window.innerWidth / 2);
  });
  expect(centerOffset).toBeLessThan(2);
  await page.keyboard.press('Escape');
  await expect(button('Ampliar imagem')).toBeVisible();
  for (let n = 2; n <= 4; n++) {
    if (mobile) await button('Próxima etapa').tap();
    else await page.keyboard.press('ArrowRight');
    await slide(n, 4);
  }
  await expect(dialog.getByRole('link', { name: 'Entrar na urna' })).toHaveAttribute('href', '/urna');
  await button('Organizar eleição').click();
  await expect(page).toHaveURL(origin + '/#organizar');
  await slide(1, 8);
  await capture(page, 'como-organizar' + suffix);
  for (let n = 2; n <= 8; n++) {
    await button('Próxima etapa').click();
    await slide(n, 8);
  }
  await expect(dialog.getByRole('link', { name: 'Administração' })).toHaveAttribute(
    'href',
    '/?acesso=entrar',
  );
  await button('Concluir guia').click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(origin + '/');
  await button('Sobre a Urna').click();
  await expect(dialog.getByText(/Davi Cardoso/)).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await page.goto(origin + '/#organizar', { waitUntil: 'networkidle' });
  await slide(1, 8);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await home();
  await activate(urn);
  await expect(page.getByText('Urna sem vínculo')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Conecte a urna' })).toBeVisible();
  await home();
  await activate(admin);
  await expect(page.getByRole('heading', { name: 'Entrar no painel' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await capture(page, 'acesso' + suffix);
  await link('Criar conta').click();
  await expect(page.getByRole('heading', { name: 'Crie sua conta' })).toBeVisible();
  await expect(page.getByText('8 a 128 caracteres')).toBeVisible();
  await capture(page, 'cadastro' + suffix);
  await page.getByRole('button', { name: 'Mostrar senha' }).click();
  await page.goBack();
  await expect(page.locator('#senha')).toHaveAttribute('type', 'password');
  await expect(page.locator('#senha')).toHaveAttribute('autocomplete', 'current-password');
  await link(/^Início$/).click();
  await expect(urn).toBeVisible();
  if (mobile) {
    for (const [width, height] of [
      [320, 568],
      [480, 320],
      [568, 320],
      [720, 500],
      [650, 700],
      [768, 1024],
      [801, 740],
      [1024, 590],
    ]) {
      await page.setViewportSize({ width, height });
      await home();
      await capture(page, 'entrada-' + width);
      await expect(admin).toBeInViewport({ ratio: 1 });
      await expect(button('Como usar')).toBeInViewport({ ratio: 1 });
      await admin.tap();
      await expect(page.locator('#senha')).toBeVisible();
      await capture(page, 'acesso-' + width);
      await link('Criar conta').tap();
      await expect(page.getByText('8 a 128 caracteres')).toBeVisible();
      await capture(page, 'cadastro-' + width);
    }
  }
  await home();
  await activate(admin);
  const email = 'teste' + suffix + '@example.test';
  const password = 'teste-apenas-local';
  const senha = page.locator('#senha');
  await page.locator('#email').fill(email);
  await senha.fill(password);
  await page.getByRole('button', { name: 'Mostrar senha' }).click();
  await expect(senha).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('Confira seu e-mail e sua senha.');
  await link('Criar conta').click();
  await expect(senha).toHaveAttribute('autocomplete', 'new-password');
  await expect(senha).toHaveAttribute('type', 'password');
  await expect(senha).toHaveValue('');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('#email')).toHaveValue(email);
  await senha.fill(password);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(origin + '/painel');
  await home();
  await expect(admin).toHaveAttribute('href', '/painel');
  await expect(admin).toHaveText('Abrir painel');
  await button('Como usar').click();
  await slide(1, 8);
  await button('Fechar guia').click();
  await expect(dialog).toHaveCount(0);
  await home();
  await activate(admin);
  await expect(page).toHaveURL(origin + '/painel');
  await context.clearCookies();
  await home();
  await activate(admin);
  await page.locator('#email').fill(email);
  await senha.fill(password);
  await senha.press('Enter');
  await expect(page).toHaveURL(origin + '/painel');
  await context.close();
  console.log(mobile ? 'Toque e layout responsivo OK' : 'Teclado e sessão OK');
}

let browser;
try {
  const { handler } = await import('../build/handler.js');
  server.on('request', handler);
  const edge = process.platform === 'win32' && !existsSync(chromium.executablePath());
  browser = await chromium.launch({
    channel: edge ? 'msedge' : undefined,
    args: ['--disable-background-networking', '--disable-sync', '--mute-audio'],
  });
  await visit(browser, false);
  await visit(browser, true);
  expect(errors).toEqual([]);
  console.log('Capturas salvas em', output);
} finally {
  await browser?.close();
  server.close();
  server.closeAllConnections();
  await (await globalThis.urnaDb)?.close();
}
