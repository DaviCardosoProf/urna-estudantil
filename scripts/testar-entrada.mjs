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
  const admin = link(/Administração/);
  const urn = link(/Entrar na urna/);
  const activate = async (target) => {
    if (mobile) return target.tap();
    // Percorre a ordem real de tabulação antes de acionar o cartão.
    for (let i = 0; i < 6 && !(await target.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(target).toBeFocused();
    await page.keyboard.press('Enter');
  };
  const home = () => page.goto(origin, { waitUntil: 'networkidle' });
  await home();
  await expect(link('Simular votação')).toHaveAttribute('href', '/urna/teste');
  await capture(page, 'entrada' + suffix);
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
      [650, 700],
      [768, 1024],
      [801, 740],
      [1024, 590],
    ]) {
      await page.setViewportSize({ width, height });
      await home();
      await capture(page, 'entrada-' + width);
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
