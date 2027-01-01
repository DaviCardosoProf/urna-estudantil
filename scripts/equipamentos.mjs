// Somente na prévia local descartável. Não envia dados para a escola nem para produção.
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import decode from 'jsqr';
const button = (p, name) => p.getByRole('button', { name, exact: true });
const report = (p) => p.getByAltText('QR Code do resultado de teste');
function local(origin) {
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  assert.equal(process.env.URNA_MEMORY, '1');
  assert.equal(process.env.URNA_DATABASE_URL, '');
}
async function camera(page, img) {
  await page.evaluate(async (src) => {
    const picture = new Image();
    picture.src = src;
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 480;
    const ctx = canvas.getContext('2d');
    function frame() {
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 480, 480);
      ctx.drawImage(picture, 60, 60, 360, 360);
    }
    frame();
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (constraints.audio !== false) throw Error('Microfone desnecessário');
      const stream = canvas.captureStream(8);
      window.testTrack = stream.getVideoTracks()[0];
      const loop = setInterval(
        () => (window.testTrack.readyState === 'ended' ? clearInterval(loop) : frame()),
        125,
      );
      return stream;
    };
  }, img);
}
export async function equipment(origin, booths, admin, evidence) {
  local(origin);
  const panel = admin.page;
  const failures = [],
    probes = [],
    errors = [];
  for (const { page } of [...booths, admin]) {
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (r.method() !== 'GET' && r.method() !== 'HEAD' && r.url() !== origin + '/validacao/grupo')
        failures.push(r.method());
    });
  }
  await Promise.all(
    booths.map(async ({ page }, i) => {
      await page.addInitScript(() => {
        window.cues = [];
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
          window.cues.push(Math.round(this.buffer.duration * 1000));
          return start.apply(this, args);
        };
      });
      await page.goto(origin + '/validacao');
      await report(page).waitFor();
      if (i <= 1) await booths[i].shot(i ? 'teste-mobile' : 'teste-desktop');
    }),
  );
  // Antecipa apenas o instante agendado no banco descartável.
  await panel.route('**/validacao/grupo', async (route) => {
    if (route.request().postDataJSON().action !== 'create') return route.continue();
    const res = await route.fetch();
    assert.equal(res.status(), 200);
    const g = await res.json();
    g.slot = Math.ceil(Date.now() / 1000) + 32;
    const db = await globalThis.urnaDb;
    await db.transaction((q) =>
      q('update urna_ensaio.grupos set inicio=$1 where codigo=$2', [g.slot, g.code]),
    );
    await route.fulfill({ response: res, json: g });
  });
  await panel.goto(origin + '/validacao?painel=1');
  const ticket = panel.locator('.ticket strong');
  await ticket.waitFor();
  const code = await ticket.innerText();
  assert.match(code, /^\d{6}$/);
  const pixels = await panel.getByAltText('QR Code para entrar no grupo').evaluate(async (img) => {
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, 256, 256);
    return Array.from(ctx.getImageData(0, 0, 256, 256).data);
  });
  const invitation = decode(new Uint8ClampedArray(pixels), 256, 256)?.data;
  assert.equal(invitation, origin + '/validacao?grupo=' + code);
  await admin.shot('grupo');
  await panel.reload();
  await ticket.waitFor();
  assert.equal(await ticket.innerText(), code);
  const sync = async () => {
    await expect(panel.locator('.device.awaiting')).toHaveCount(6, { timeout: 23000 });
    await admin.shot('grupo-inscritos');
    await admin.context.setOffline(true);
  };
  let dropped = 0;
  await booths[3].page.route('**/validacao/grupo', async (route) => {
    const req = route.request().postDataJSON();
    if (req.action === 'send' && req.report.includes(':1:2:' + code + ':') && !dropped) {
      const result = await route.fetch();
      assert.equal(result.status(), 200);
      dropped++;
      return route.abort('connectionreset');
    }
    return route.continue();
  });
  await Promise.all([
    sync(),
    Promise.all(
      booths.map(async ({ page, context }, i) => {
        page.on('request', (r) => {
          if (r.url().endsWith('/validacao/rede?p=1')) probes.push(Date.now());
        });
        if (i === 0) {
          await button(page, 'Entrar no grupo').click();
          await page.getByLabel('Código de seis dígitos').fill(code);
          await button(page, 'Sincronizar').click();
        } else await page.goto(invitation);
        await page.getByText('Aguardando o grupo', { exact: true }).waitFor({ timeout: 8000 });
        await button(page, 'Testar sons').click();
        await button(page, 'Ouvi os sons').waitFor();
        assert.deepEqual(await page.evaluate(() => window.cues), [171, 68, 160, 986]);
        await button(page, 'Ouvi os sons').click();
        await page
          .getByText('Resultado enviado ao painel.', { exact: true })
          .waitFor({ timeout: 52000 });
        await expect(page.getByText(/3 de 3 respostas/)).toBeVisible();
        await button(page, 'Testar queda de rede').click();
        await page.getByText(/Desconecte só/).waitFor();
        await context.setOffline(true);
        await page.getByText(/Queda detectada/).waitFor();
        await context.setOffline(false);
        await page.getByText(/Reconectou e preservou/).waitFor();
        await page.getByText('Resultado enviado ao painel.', { exact: true }).waitFor();
        if (i <= 1) await booths[i].shot(i ? 'retomada-mobile' : 'retomada-desktop');
      }),
    ),
  ]);
  assert.equal(dropped, 1);
  await expect(panel.locator('.device .done')).toHaveCount(0);
  await admin.context.setOffline(false);
  await expect(panel.locator('.device .done')).toHaveCount(6, { timeout: 14000 });
  await expect(panel.locator('.device')).toHaveCount(6);
  assert.equal(await panel.locator('video').count(), 0);
  console.log(
    'Seis resultados automáticos sem câmera. Painel reconectado e resposta de envio perdida recuperada.',
  );
  await admin.shot('painel-automatico');
  await panel.setViewportSize({ width: 390, height: 844 });
  await admin.shot('resultado-seis');
  await panel.setViewportSize({ width: 1366, height: 850 });
  await booths[0].page.reload();
  await booths[0].page.getByText('Resultado enviado ao painel.', { exact: true }).waitFor();
  await expect(panel.locator('.device')).toHaveCount(6);
  assert.equal(probes.length, 6);
  const spread = Math.max(...probes) - Math.min(...probes);
  assert.ok(spread <= 2000, 'Medições não simultâneas');
  const images = await Promise.all(
    booths.map(async (b) => {
      await b.page.getByText('Mostrar QR Code', { exact: true }).click();
      await report(b.page).waitFor();
      return report(b.page).getAttribute('src');
    }),
  );
  const manual = () => panel.getByText('Adicionar por QR Code', { exact: true }).click();
  await manual();
  await camera(panel, images[0]);
  await button(panel, 'Ler resultados').click();
  await panel.getByText(/Já recebido/).waitFor();
  await button(panel, 'Fechar câmera').click();
  assert.equal(await panel.evaluate(() => window.testTrack.readyState), 'ended');
  const upload = async (src) =>
    panel.locator('input[type=file]').setInputFiles({
      name: 'resultado.png',
      mimeType: 'image/png',
      buffer: Buffer.from(src.split(',')[1], 'base64'),
    });
  for (let i = 0; i < images.length; i++) {
    await upload(images[i]);
    await expect(panel.locator('.device')).toHaveCount(6);
  }
  await expect(panel.locator('.device .done')).toHaveCount(6);
  const [d] = await Promise.all([panel.waitForEvent('download'), button(panel, 'Baixar CSV').click()]);
  const dest = join(evidence, 'diagnostico.csv');
  await d.saveAs(dest);
  const csv = await readFile(dest, 'utf8');
  assert.equal(csv.trim().split(/\r?\n/).length, 7);
  assert.ok(!/URNA1:|@|Estudante de teste/.test(csv));
  await panel.evaluate(() => {
    const k = 'ue-validacao:painel-v2';
    const data = JSON.parse(sessionStorage.getItem(k));
    data.reports = [];
    data.enrolled = [];
    sessionStorage.setItem(k, JSON.stringify(data));
  });
  await panel.reload();
  await expect(panel.locator('.device .done')).toHaveCount(6, { timeout: 12000 });
  await manual();
  await panel.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Negada', 'NotAllowedError');
    };
  });
  await button(panel, 'Ler resultados').click();
  await panel.getByText(/Câmera indisponível/).waitFor();
  await panel.setViewportSize({ width: 1366, height: 850 });
  assert.deepEqual(failures, []);
  assert.deepEqual(errors, []);
  console.log('Seis medições simultâneas. Diferença entre inícios em ms:', spread);
  await writeFile(
    join(evidence, 'rede.json'),
    JSON.stringify(
      {
        ambiente: 'prévia local',
        urnas: 6,
        intervaloMs: spread,
        sonsPorUrna: 4,
        resultadosAutomaticos: 6,
        leiturasNecessarias: 0,
        gravacoesEleitorais: 0,
      },
      null,
      2,
    ),
  );
}
export async function pairByQR(origin, admin, booth, actions) {
  local(origin);
  const panel = admin.page;
  await booth.page.goto(origin + '/urna');
  const image = await booth.page.getByAltText('QR Code de autorização desta urna').getAttribute('src');
  await panel.goto(origin + actions.replace('/votacao/dados', '/votacao?secao=urnas'));
  await button(panel, 'Adicionar urna').click();
  await camera(panel, image);
  await button(panel, 'Ler QR Code').click();
  await expect(panel.getByRole('dialog')).toHaveCount(0, { timeout: 12000 });
  await expect.poll(() => panel.evaluate(() => window.testTrack?.readyState)).toBe('ended');
  console.log('Pareamento por QR de autorização aprovado com câmera simulada.');
}
export async function interrupt(origin, booths) {
  local(origin);
  const deliveries = booths.map(() => ({ cast: 0, status: 0 }));
  let unlock;
  const barrier = new Promise((resolve) => {
    unlock = resolve;
  });
  let arrived = 0;
  await Promise.all(
    booths.map(async ({ page, context }, i) => {
      await page.goto(origin + '/urna');
      await button(page, 'Iniciar votação').click();
      await page.locator('.paper .slate').first().click();
      if (i === 1) {
        await context.setOffline(true);
        await expect(button(page, 'Confirmar')).toBeDisabled();
        await context.setOffline(false);
        await expect(button(page, 'Confirmar')).toBeEnabled();
      }
      await page.route('**/urna/voto', async (route) => {
        const { command } = route.request().postDataJSON();
        if (command.action === 'cast') {
          deliveries[i].cast++;
          if (++arrived === booths.length) unlock();
          await Promise.race([
            barrier,
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error('Faltou uma das seis confirmações')), 15000).unref(),
            ),
          ]);
          if (i === 0 || i === 2) {
            const res = await route.fetch();
            assert.equal(res.status(), 200);
            await context.setOffline(true);
            await route.abort('connectionreset');
            return;
          }
        } else if (command.action === 'status') deliveries[i].status++;
        await route.continue();
      });
    }),
  );
  await Promise.all(
    booths.map(async ({ page, context }, i) => {
      await button(page, 'Confirmar').click();
      if (i === 0 || i === 2) {
        await page.getByText('Confirmação pendente', { exact: true }).waitFor();
        const keys = await page.evaluate(() =>
          Object.entries(sessionStorage)
            .filter(([key]) => key.startsWith('urna-pending-'))
            .map(([, item]) => Object.keys(JSON.parse(item)).sort()),
        );
        assert.deepEqual(keys, [['round', 'session']]);
        // O terceiro navegador perde também a página, mas mantém a aba.
        if (i === 2) await page.goto('about:blank');
        await context.setOffline(false);
        if (i === 2) await page.goto(origin + '/urna');
      }
      await page.getByText('Voto registrado', { exact: true }).first().waitFor();
      assert.equal(
        await page.evaluate(() =>
          Object.keys(sessionStorage).some((k) => k.startsWith('urna-pending-')),
        ),
        false,
      );
    }),
  );
  assert.ok(deliveries.every((d) => d.cast === 1));
  assert.ok(deliveries[0].status > 0 && deliveries[2].status > 0);
  console.log(
    'Seis confirmações concorrentes. Duas respostas perdidas após gravação, uma reabertura na mesma aba e nenhum reenvio.',
  );
  for (const b of booths) await b.page.close();
}
