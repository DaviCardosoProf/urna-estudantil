// Fluxo de aceite da preparação. Toda a escola é fictícia e o banco só existe neste processo.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { client } from './escolas.mjs';

const students = [
  'Ana Martins',
  'Bruno Costa',
  'Cecília Lima',
  'Daniel Souza',
  'Eva Nunes',
  'Fabio Dias',
  'Gabi Alves',
  'Iara Luz',
  'Inativo Silva',
];
const csv = [
  '\uFEFFRelatório;2026',
  '',
  '',
  '',
  '',
  '',
  'Nº de chamada;Nome do Aluno;RA;Dig. RA;Data de Nascimento;Email Microsoft;Email Google;Situação do Aluno',
  ...students.map((name, i) =>
    [i + 1, name, String(i + 1).padStart(12, '0'), 'X', '', '', '', i === 8 ? 'Inativo' : 'Ativo'].join(
      ';',
    ),
  ),
].join('\r\n');

export async function testPreparation({ owner, page, nav, heading, shot, output }) {
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
  const link = (name) => page.getByRole('link', { name, exact: true });
  const resize = async (name, widths) => {
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 500 ? 800 : 820 });
      await shot(name + '-' + width);
    }
    await page.setViewportSize({ width: 1330, height: 860 });
  };
  const saved = async () => expect(page.locator('main .saved')).toHaveText('Salvo');
  const add = async (name, group, ra) => {
    await button('Adicionar').click();
    await page.locator('#student-name').fill(name);
    await page.locator('#class').fill(group);
    await page.locator('#ra').fill(ra);
    await button('Salvar estudante').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await nav('Configurações').click();
  await heading('Padrões para novas eleições');
  await button('Maioria simples').click();
  await expect(button('Maioria simples')).toHaveAttribute('aria-pressed', 'true');
  await shot('padroes');
  await resize('padroes', [320, 801]);
  await nav('Visão geral').click();
  await button('Nova eleição').click();
  await button('Cadastrar chapa').waitFor();
  const path = new URL(page.url()).pathname;
  const station = path + '/votacao/dados';
  const school = owner.cookies.get('school');
  await shot('inicio');
  await nav('Regras da eleição').click();
  await expect(button('Maioria simples')).toHaveAttribute('aria-pressed', 'true');
  await button('Maioria absoluta').click();
  await expect(button('Restaurar padrão da escola')).toBeVisible();
  await shot('regras');
  await resize('regras', [320, 801]);
  await nav('Configurações').click();
  await expect(button('Maioria simples')).toHaveAttribute('aria-pressed', 'true');
  await nav('Preparação').click();
  await expect(nav('Preparação')).toHaveAttribute('aria-current', 'page');
  await button('Cadastrar chapa').click();
  await page.locator('#name').fill('Voz Ativa');
  await button('Cadastrar e aprovar').click();
  await link('Importar estudantes').click();
  await heading('Importar lista');
  await shot('importacao');
  await resize('importacao', [320, 801]);
  const sample = join(output, 'Alunos-SED-ficticios.csv');
  await writeFile(sample, csv);
  for (let i = 0; i < 2; i++) {
    if (i) {
      await nav('Estudantes').click();
      await button('Importar').click();
      await heading('Importar lista');
    }
    await page.getByLabel('Selecionar arquivo').setInputFiles(sample);
    await heading('Qual é a turma?');
    await expect(page.getByText('Lista da SED', { exact: true })).toBeVisible();
    if (i) {
      await button('8º A').click();
    } else {
      await page.locator('#choose-room').fill('8º A');
      await shot('turma');
    }
    await button('Ver prévia').click();
    await heading('Confira a lista');
    await expect(page.getByText('8 estudantes · 1 fora da situação ativa')).toBeVisible();
    await expect(page.getByText('Inativo Silva')).toHaveCount(0);
    if (!i) {
      await shot('previa');
      await resize('previa', [320]);
      await button('Confirmar importação').click();
      await expect(page.getByText('8 aptos', { exact: true })).toBeVisible();
    } else {
      await expect(button('8 sem mudanças')).toBeVisible();
      await shot('reimportacao');
      await button('Concluir sem alterações').click();
    }
  }
  await heading('Estudantes');
  await expect(page.locator('.record.row')).toHaveCount(8);
  await expect(page.getByText('Inativo Silva')).toHaveCount(0);
  await add('João Melo', '9º B', '');
  await button('Preferências do cadastro').click();
  await page.getByLabel('Exigir RA ou matrícula').check();
  await button('Salvar preferência').click();
  await link('Ver eleitores').click();
  await expect(page.getByText(/Falta o RA/)).toBeVisible();
  await link('Corrigir cadastro').click();
  await expect(page.locator('.record.row')).toHaveCount(1);
  await button(/João Melo/).click();
  await page.locator('#ra').fill('X0025');
  await button('Salvar estudante').click();
  await expect(page.locator('.record.row')).toHaveCount(9);
  await shot('estudantes');
  await resize('estudantes', [320, 390, 801, 1024]);
  await link('Ver eleitores').click();
  await expect(page.locator('.total')).toHaveText('9 de 9 aptos');
  await button('Todas as turmas').click();
  await button('9º B').click();
  await expect(page.locator('.total')).toHaveText('8 de 9 aptos');
  await button(/^Incluir João/).click();
  await expect(page.locator('.total')).toHaveText('9 de 9 aptos');
  await button(/^Excluir Ana/).click();
  await expect(page.locator('.total')).toHaveText('8 de 9 aptos');
  await saved();
  await shot('eleitores');
  await resize('eleitores', [320, 390, 801]);
  await nav('Chapas').click();
  await button('Nova chapa').click();
  await page.locator('#name').fill('Nova Geração');
  await button('Salvar para revisar').click();
  await button('Resumo').click();
  await button('Revisar chapas').waitFor();
  await shot('pendencias');
  await button('Revisar chapas').click();
  await button('Aprovar').waitFor();
  await shot('chapas');
  await resize('chapas', [320, 801]);
  await button('Aprovar').click();
  await expect(page.getByText('2 aprovadas', { exact: true })).toBeVisible();
  await button('Resumo').click();
  await button('Adicionar urna').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await nav('Chapas').click();
  await nav('Urnas').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await shot('urnas');
  await resize('urnas', [320]);
  await button('Resumo').click();
  await button('Adicionar urna').click();
  const booth = client();
  const pending = await booth.call('/urna/estado', {});
  await page.locator('#code').fill(pending.code);
  await page.locator('#nickname').fill('Biblioteca');
  await button('Autorizar urna').click();
  await button('Abrir votação').waitFor();
  await shot('preparacao');
  await resize('preparacao', [320, 390, 801, 1024]);
  const second = await owner.form('/painel?/update', { action: 'draft', school }, 303);
  const another = await owner.call(second + '/votacao/dados');
  expect(another.ready.devices).toBe(0);
  expect(another.ready.eligible).toBe(9);
  expect((await owner.call(second + '/ajustes')).rules.victory).toBe('simple');
  expect((await owner.call(station)).ready.devices).toBe(1);
  await button('Abrir votação').click();
  await heading('Votação aberta');
  await expect(nav('Turnos')).toBeVisible();
  await expect(nav('Regras da eleição')).toHaveCount(0);
  const opened = await owner.call(station);
  expect(opened.totals.eligible).toBe(8);
  const attendance = async () =>
    (await owner.call(station + '?chamada=' + opened.round)).rows.map((r) => r.name).sort();
  const names = await attendance();
  expect(names).toContain('João Melo');
  expect(names).not.toContain('Ana Martins');
  await nav('Estudantes').click();
  await expect(page.getByText(/já foi fixada/)).toBeVisible();
  await add('Novo Cadastro', '8º A', 'X9000');
  await shot('lista-fixada');
  expect(await attendance()).toEqual(names);
  expect((await owner.call(station)).totals.eligible).toBe(8);
  expect((await owner.call(second + '/votacao/dados')).ready.eligible).toBe(10);

  // Uma lista completa afeta o cadastro da escola, sem alterar a chamada já fixada.
  for (const complete of [false, true]) {
    await button('Importar').click();
    if (complete) await button('Completa').click();
    await page.getByLabel('Selecionar arquivo').setInputFiles({
      name: 'Personalizado.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Código;Aluno;Turma\r\nA2027;Lorena Costa;6º C'),
    });
    if (!complete) {
      await heading('Confira as colunas');
      await page.locator('#col-registration').selectOption({ label: 'Código · 1' });
      await button('Ver prévia').click();
    }
    await heading('Confira a lista');
    if (complete) {
      await expect(page.getByText('Formato da escola')).toBeVisible();
      await expect(button('10 inativações')).toBeVisible();
      await shot('completa');
    }
    await button('Confirmar importação').click();
    await heading('Estudantes');
    expect((await owner.call(second + '/votacao/dados')).ready.eligible).toBe(complete ? 1 : 11);
    expect(await attendance()).toEqual(names);
  }
}
