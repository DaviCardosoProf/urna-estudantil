import { expect } from '@playwright/test';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { memory } from './escolas.mjs';

export async function testReports({ page, nav, heading, owner, actions, output, shot }) {
  const link = (name) => page.getByRole('link', { name, exact: true });
  const download = async (name, filename) => {
    const action = page.waitForEvent('download', { timeout: 12000 });
    await link(name).click();
    const file = await action;
    const dest = join(output, filename);
    await file.saveAs(dest);
    return readFile(dest);
  };
  const size = (width) => page.setViewportSize({ width, height: 820 });
  await nav('Histórico').click();
  await heading('Histórico');
  await expect(page.locator('.archives .row')).toHaveCount(1);
  const card = page.locator('.archives .row');
  const mismatch = process.argv.includes('--inconclusiva');
  await expect(card.locator('h2')).toHaveText('Grêmio Estudantil 2026');
  await expect(card.locator('.archive-state')).toContainText(mismatch ? 'Inconclusiva' : 'Arquivada');
  await expect(card.locator('small')).toContainText(mismatch ? '29 de 48' : '30 de 48');
  await expect(card.locator('.turnout-link b')).toHaveText(mismatch ? '60,4%' : '62,5%');
  await shot('historico');
  await size(320);
  expect(await card.locator('progress').evaluate((el) => el.clientWidth)).toBeGreaterThan(220);
  await shot('historico-320');
  await card.getByRole('link', { name: /Ver lista de presença/ }).click();
  await heading('Lista de presença');
  await expect(page.getByRole('button', { name: /Marcar presença|Desfazer presença/ })).toHaveCount(0);
  await page.goBack();
  await heading('Histórico');
  await page.locator('.archives').getByRole('link', { name: 'Relatórios' }).click();
  await heading('Relatórios');
  const pdf = 'Baixar resultado em PDF';
  const csv = 'Baixar lista de presença';
  await expect(link(csv)).toBeVisible();
  await shot('arquivos-320');
  await size(390);
  await shot('arquivos-390');
  await size(801);
  await shot('arquivos-801');
  await size(1340);
  await shot('arquivos');
  if (process.argv.includes('--inconclusiva')) {
    await expect(link(pdf)).toHaveCount(0);
    await expect(page.getByText('Eleição inconclusiva')).toBeVisible();
    await download(csv, 'inconclusiva.csv');
    return;
  }
  const result = await download(pdf, 'resultado.pdf');
  const multiple = process.argv.includes('--turnos');
  expect((await PDFDocument.load(result)).getPageCount()).toBe(multiple ? 2 : 1);
  if (multiple) {
    const picker = page.getByLabel('Selecionar turno');
    await picker.selectOption({ index: 0 });
    await expect(page.locator('.summary .numbers strong')).toHaveText(['0', '48', '0']);
    const first = await download(csv, 'primeiro-turno.csv');
    expect(first.toString()).not.toContain('"Sim"');
    await shot('primeiro-turno');
    await picker.selectOption({ index: 1 });
    await expect(page.locator('.summary .numbers strong')).toHaveText(['30', '48', '30']);
  }
  const participation = await download('Baixar participação por turma', 'participacao.csv');
  const byClass = participation
    .toString()
    .trim()
    .split('\r\n')
    .slice(1)
    .map((line) => line.replaceAll('"', '').split(';'));
  expect(byClass).toHaveLength(4);
  expect(byClass.reduce((s, r) => s + Number(r[4]), 0)).toBe(48);
  expect(byClass.reduce((s, r) => s + Number(r[5]), 0)).toBe(30);
  const saved = await download(csv, 'presencas.csv');
  const data = saved.toString();
  expect(data.charCodeAt(0)).toBe(65279);
  expect(data.trim().split('\r\n')).toHaveLength(49);
  expect(data.match(/"Sim"/g)).toHaveLength(30);
  expect(data).not.toMatch(/Voz Ativa|Nova Geração|cédula|opção|votos/i);
  expect(data.match(/Érica Gonçalves/g)).toHaveLength(2);
  const { school } = await owner.call(actions);
  const db = await memory();
  const roster = '/painel/' + school + '/estudantes';
  const version = (await owner.call(roster)).match(/[a-f0-9]{64}/)[0];
  const [student] = await db.transaction((q) =>
    q("select id from urna.students where school_id=$1 and registration='RA0048'", [school]),
  );
  await owner.call(roster + '/cadastro', {
    version,
    action: {
      type: 'save',
      id: student.id,
      entry: {
        name: 'Nome atualizado',
        registration: 'RA0048',
        call_no: '12',
        classroom: 'Outra turma',
      },
    },
  });
  await link('Consultar lista').click();
  await heading('Lista de presença');
  await expect(page.getByRole('button', { name: /Marcar presença|Desfazer presença/ })).toHaveCount(0);
  const search = page.getByLabel('Buscar na chamada');
  if (multiple) {
    const picker = page.getByLabel('Selecionar turno');
    await picker.selectOption({ index: 0 });
    await expect(page.getByText('Ausente', { exact: true })).toHaveCount(10);
    await picker.selectOption({ index: 1 });
    await expect(page.getByText('Presente', { exact: true })).toHaveCount(10);
  }
  await search.fill('erica');
  await expect(page.getByText('Érica Gonçalves', { exact: true })).toHaveCount(2);
  await expect(page.getByText('Nome atualizado', { exact: true })).toHaveCount(0);
  await shot('homonimos');
  await size(320);
  await shot('nominal-320');
  await size(1340);
  await search.clear();
  await shot('nominal');
  expect((await download(csv, 'presencas-apos-alteracao.csv')).equals(saved)).toBe(true);
  await link('Voltar aos relatórios').click();
  expect(
    (await download('Baixar participação por turma', 'participacao-apos-alteracao.csv')).equals(
      participation,
    ),
  ).toBe(true);
  console.log('PDF, totais de turma e preservação da lista histórica OK');
}
