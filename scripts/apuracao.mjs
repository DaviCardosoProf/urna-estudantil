import { expect } from '@playwright/test';

// Exercita o fluxo real do administrador e consulta cada terminal, sem dados de produção.
export async function testResults({ page, nav, button, heading, shot, owner, actions, booth, second }) {
  const exact = (name) => page.getByRole('button', { name, exact: true });
  const link = (name) => page.getByRole('link', { name, exact: true });
  const size = (width, height = 820) => page.setViewportSize({ width, height });
  const states = async (state) => {
    for (const client of [booth, second])
      expect((await client.call('/urna/estado', {})).state).toBe(state);
  };
  await nav('Turnos').click();
  await heading('Votação aberta');
  await states('open');
  await expect(page.locator('main')).not.toContainText('Voz Ativa');
  await expect(page.locator('.meter strong')).toHaveText('62,5%');
  await expect(page.locator('.numbers strong')).toHaveText(['30', '30', '48']);
  await shot('acompanhamento');
  for (const w of [390, 320, 801]) {
    await size(w);
    await shot('turno-' + w);
  }
  await size(1300);
  await nav('Chamada').click();
  await page.locator('details summary').click();
  await expect(page.locator('.classes button')).toHaveCount(4);
  await expect(page.locator('.classes b')).toHaveText(['100%', '100%', '50%', '0%']);
  await shot('por-turma');
  await button('Filtrar turma 8º A').click();
  await page.getByLabel('Presença', { exact: true }).selectOption('no');
  await expect(button(/Marcar presença de/)).toHaveCount(6);
  await exact('Limpar filtros').click();
  await button(/Desfazer presença de Estudante 01/).click();
  await expect(button(/Marcar presença de Estudante 01/)).toBeVisible();
  await nav('Turnos').click();
  await expect(page.locator('.difference')).toContainText('1 cédula a mais');
  await exact('Encerrar').click();
  await expect(page.getByRole('dialog')).toContainText('diferença de 1');
  await exact('Encerrar votação').click();
  await heading('Confira a chamada');
  await states('closed');
  await expect(page.locator('.winner,.score')).toHaveCount(0);
  await expect(exact('Confirmar e arquivar')).toHaveCount(0);
  await shot('divergencia');
  if (process.argv.includes('--inconclusiva')) {
    await exact('Arquivar como inconclusiva').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Arquivar como inconclusiva' }).click();
    await heading('Eleição inconclusiva');
    await expect(page.locator('.winner,.score')).toHaveCount(0);
    await states('blocked');
    await shot('inconclusiva');
    return;
  }
  await exact('Conferir presenças').click();
  await heading('Chamada');
  await button(/Marcar presença de Estudante 01/).click();
  await link('Ir à apuração').click();
  await heading('Resultado da votação');
  const confirmCounts = async () => {
    await expect(page.locator('.winner strong')).toHaveText('Voz Ativa');
    await expect(page.locator('.stamp strong')).toHaveText('17');
    await expect(page.locator('.totals .numbers strong')).toHaveText(['30', '48', '30']);
    await expect(page.locator('.rate b')).toHaveText('62,5%');
  };
  await confirmCounts();
  await shot('apuracao');
  for (const w of [390, 320, 801]) {
    await size(w);
    await confirmCounts();
    await shot('apuracao-' + w);
  }
  await size(1300);
  await button(/Ver placar|Ver rodadas e votos/).click();
  await expect(page.locator('.score b')).toHaveText(['17', '10', '2', '1']);
  await expect(page.locator('.count')).toContainText('27 votos válidos');
  await shot('placar');
  await size(320);
  await shot('placar-320');
  await size(1300);
  await exact('Resumo').click();
  await nav('Visão geral').click();
  await heading('Grêmio Estudantil 2026');
  await expect(page.getByText('Conferir resultado')).toBeVisible();
  await shot('conferencia');
  await link('Conferir resultado').click();
  await heading('Resultado da votação');
  if (process.argv.includes('--imediato')) {
    await exact('Confirmar e arquivar').click();
  } else {
    await exact('Apenas confirmar').click();
    await heading('Chapa eleita');
    await confirmCounts();
    await expect(page.locator('.signal')).toHaveText('Concluída');
    await shot('confirmada');
    await exact('Arquivar eleição').click();
    await exact('Arquivar').click();
  }
  await expect(page.locator('.signal')).toHaveText('Arquivada');
  await confirmCounts();
  await states('blocked');
  await shot('arquivada');
  const archived = await owner.call(actions);
  if (process.argv.includes('--turnos')) {
    expect(archived.reports).toHaveLength(2);
    expect(archived.reports[0].scores.map((x) => x.votes)).toEqual([0, 0, 0, 0]);
  }
  expect(archived.reports.at(-1).scores.map((x) => x.votes)).toEqual([17, 10, 2, 1]);
}
