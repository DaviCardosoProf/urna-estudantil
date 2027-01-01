import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { read } from '@e965/xlsx';
import { inspectSheet, extractSheet, parseSheet } from './sheet';
const csv = (s: string) => new TextEncoder().encode(s).buffer;

it('reconhece a SED sem exportar dados de contato e ignora as demais situações', async () => {
  const header =
    'Nº de chamada;Nome do Aluno;RA;Dig. RA;Data de Nascimento;Email Microsoft;Email Google;Situação do Aluno';
  const data = Array.from({ length: 45 }, (_, i) =>
    [
      i + 1,
      'Estudante ' + i,
      String(i + 1).padStart(12, '0'),
      'X',
      '01/01/2000',
      'a@example.test',
      'b@example.test',
      i < 33 ? 'Ativo' : 'Transferido',
    ].join(';'),
  );
  const sheet = await inspectSheet(
    'Alunos.csv',
    csv(['\ufeffRelatório;2026', '', '', '', '', '', '' + header, ...data].join('\r\n')),
  );
  expect(sheet.info.sed).toBe(true);
  expect(sheet.info.headers.slice(4, 7)).toEqual(['', '', '']);
  expect(() => extractSheet(sheet, sheet.info.columns)).toThrow(/Turma/);
  const res = extractSheet(sheet, sheet.info.columns, '7º B');
  expect(res.rows).toHaveLength(33);
  expect(res.skipped).toBe(12);
  expect(res.rows[0]).toEqual({
    line: 8,
    name: 'Estudante 0',
    registration: '000000000001X',
    call_no: '1',
    classroom: '7º B',
  });
  expect(JSON.stringify(res)).not.toMatch(/example|2000/);
  expect(() => extractSheet(sheet, { ...sheet.info.columns, status: -1 }, '7º B')).toThrow(/situação/);
});
it('usa a correspondência da escola sem reaproveitar turma, arquivo ou posição física', async () => {
  const first = await inspectSheet('a.csv', csv('Aluno;Código\nEva;001'));
  const a = extractSheet(first, { ...first.info.columns, registration: 1 }, 'Turma A');
  expect(a.format).toBeDefined();
  expect(JSON.stringify(a.format)).not.toMatch(/Eva|Código|Turma A|a\.csv/);
  const next = await inspectSheet('b.csv', csv('Código;Aluno\n001;Eva'), [a.format!]);
  expect(next.info.restored).toBe(true);
  expect(extractSheet(next, next.info.columns, 'B').rows[0]).toMatchObject({
    registration: '001',
    classroom: 'B',
  });
  const dup = await inspectSheet('c.csv', csv('Aluno;Código;Código\nEva;001;002'), [a.format!]);
  expect(dup.info.restored).toBe(false);
  expect(dup.info.duplicate).toBe(true);
  expect(extractSheet(dup, { ...dup.info.columns, registration: 1 }, 'B').format).toBeUndefined();
});
it('mantém identificadores de texto no modelo Excel e os mesmos exemplos do CSV', () => {
  const file = (ext: string) => new Uint8Array(readFileSync('static/modelo-estudantes.' + ext)).buffer;
  expect(parseSheet('arquivo.xlsx', file('xlsx')).rows).toEqual(
    parseSheet('arquivo.csv', file('csv')).rows,
  );
  const sheet = read(file('xlsx'), { cellNF: true }).Sheets.Estudantes;
  expect(sheet.C2.z).toBe('@');
  expect(sheet.C5001.z).toBe('@');
});
it('evita inativação quando não há ativos e exige revisão de campos equivalentes', async () => {
  expect(() => parseSheet('a.csv', csv('Aluno;Turma;Situação\nEva;7A;Transferido'))).toThrow(
    /Nenhum estudante ativo/,
  );
  const ambiguous = await inspectSheet('a.csv', csv('Nome;Sala;Matrícula;RA\nEva;A;03;04'));
  expect(ambiguous.info.ambiguous).toContain('registration');
  expect(() => extractSheet(ambiguous, { ...ambiguous.info.columns, registration: 0 })).toThrow(
    /apenas uma vez/,
  );
});

it('mantém linhas incompletas na prévia e ignora linhas realmente vazias', () => {
  const result = parseSheet('lista.csv', csv('Aluno;Turma;Matrícula\nBia;A;01\n;;\n;B;'));
  expect(result.rows).toHaveLength(2);
  expect(result.rows[1]).toMatchObject({ name: '', classroom: 'B', line: 4 });
});
it('permite cabeçalhos personalizados após um título e protege campos de contato', async () => {
  const f = await inspectSheet(
    'a.csv',
    csv('Aluno;;;;\nPessoa;Grupo;Código;E-mail;Nascimento\nBia;B;05;aluno@example.test;2001'),
  );
  expect(f.header).toBe(1);
  const cols = { ...f.info.columns, name: 0, classroom: 1, registration: 2 };
  expect(extractSheet(f, cols).rows[0]).toMatchObject({
    name: 'Bia',
    classroom: 'B',
    registration: '05',
  });
  expect(() => extractSheet(f, { ...cols, name: 3 })).toThrow(/disponível/);
  expect(() => extractSheet(f, { ...cols, registration: 4 })).toThrow(/disponível/);
});

it('aceita uma lista com uma única coluna personalizada e turma informada na prévia', async () => {
  const t = await inspectSheet('lista.csv', csv('Participante\nAna Souza\nLeo Alves'));
  expect(extractSheet(t, { ...t.info.columns, name: 0 }, '9B').rows).toHaveLength(2);
});
