// Ensaio explícito no domínio oficial. Só utiliza o grupo temporário que este processo criou.
// Mantido fora da bateria local e das verificações públicas de leitura.
import { chromium, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
const url = 'https://urna-estudantil-oficial.vercel.app';
const browser = await chromium.launch({
  channel: existsSync(chromium.executablePath()) ? undefined : 'msedge',
  args: ['--disable-background-networking', '--disable-sync', '--mute-audio'],
});
const errors = [];
async function open(width) {
  const ctx = await browser.newContext({
    viewport: { width, height: 850 },
    locale: 'pt-BR',
    serviceWorkers: 'block',
  });
  await ctx.route('**/*', (r) => {
    const req = r.request(),
      dest = new URL(req.url());
    if (
      dest.origin !== url ||
      (req.method() === 'GET'
        ? !/^\/(validacao(\/rede)?|saude|_app\/.*|marca\.svg|favicon\.ico)$/.test(dest.pathname)
        : req.method() !== 'POST' || dest.pathname !== '/validacao/grupo')
    ) {
      return r.abort();
    }
    return r.continue();
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.name));
  return p;
}
let panel, closed;
try {
  panel = await open(390);
  await panel.goto(url + '/validacao?painel=1');
  const ticket = panel.locator('.ticket strong');
  await ticket.waitFor({ timeout: 24000 });
  const code = await ticket.innerText();
  expect(code).toMatch(/^[0-9]{6}$/);
  const group = await panel.getByRole('link', { name: 'Abrir teste do grupo' }).getAttribute('href');
  expect(group).toBe(url + '/validacao?grupo=' + code);
  const booths = await Promise.all([360, 390, 768, 1024, 1280, 1366].map(open));
  await Promise.all(
    booths.map(async (p) => {
      await p.goto(group);
      await p.getByText('Aguardando o grupo', { exact: true }).waitFor({ timeout: 18000 });
    }),
  );
  await expect(panel.locator('.device.awaiting')).toHaveCount(6, { timeout: 16000 });
  console.log('Seis aparelhos presentes no grupo oficial temporário. Aguardando o início automático.');
  await panel.screenshot({ path: 'test-results/escola/organizador-oficial.png', fullPage: true });
  // Primeiro teste de persistência antes de aguardar o horário do grupo.
  await booths[0].reload();
  await booths[0].getByText('Aguardando o grupo', { exact: true }).waitFor({ timeout: 15000 });
  await Promise.all(
    booths.map(async (p) => {
      await p.getByText('Resultado enviado ao painel.', { exact: true }).waitFor({ timeout: 195000 });
    }),
  );
  await expect(panel.locator('.device .outcome')).toHaveCount(6, { timeout: 15000 });
  await expect(panel.locator('.device .done')).toHaveCount(0);
  await expect(panel.locator('video')).toHaveCount(0);
  const rows = await panel.locator('.device').allInnerTexts();
  console.log(
    'Diagnósticos automáticos em produção',
    rows.map((r) =>
      r
        .replace(/^[A-F0-9]{8}/, '')
        .replace(/\s+/g, ' ')
        .trim(),
    ),
  );
  expect(new Set(rows.map((s) => s.slice(0, 8))).size).toBe(6);
  expect(errors).toEqual([]);
  await panel.screenshot({ path: 'test-results/escola/coleta-oficial.png', fullPage: true });
  await panel.evaluate(() => {
    const key = 'ue-validacao:painel-v2';
    const saved = JSON.parse(sessionStorage.getItem(key));
    sessionStorage.setItem(key, JSON.stringify({ ...saved, reports: [], enrolled: [] }));
  });
  await panel.reload();
  await expect(panel.locator('.device .outcome')).toHaveCount(6, { timeout: 15000 });
  console.log(
    'Painel recarregado, seis resultados. Sem câmera, confirmação de áudio ou qualquer operação eleitoral.',
  );
} finally {
  if (panel) {
    closed = await panel
      .evaluate(async () => {
        const t = JSON.parse(sessionStorage.getItem('ue-validacao:painel-v2') ?? 'null');
        if (!t) return 'sem grupo';
        const resp = await fetch('/validacao/grupo', {
          method: 'POST',
          credentials: 'omit',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'close', key: t.owner, code: t.code }),
        });
        return resp.status;
      })
      .catch(() => null);
    console.log('Encerramento do próprio grupo temporário', closed);
  }
  await browser.close();
}
expect(closed).toBe(200);
