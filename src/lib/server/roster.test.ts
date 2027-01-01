import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { utils, write } from '@e965/xlsx';
import { randomUUID } from 'node:crypto';
import { asUser, embedded, type Database } from './db';
import { changeRoster, roster, type RosterCommand } from './roster';
import { parseSheet } from '../sheet';
import { matches, preview, fields, type SheetRow } from '../students';
const me = { id: randomUUID(), email: 'gestora@example.test' };
const other = { id: randomUUID(), email: 'visita@example.test' };
let db: Database;
async function school() {
  return asUser(
    me,
    async (q) => (await q<{ id: string }>("select create_school('Escola fictícia') id"))[0].id,
    db,
  );
}
function list(sid: string) {
  return asUser(me, (q) => roster(q, sid), db);
}
async function act(sid: string, action: RosterCommand, version?: string) {
  const expected = version ?? (await list(sid)).version;
  return asUser(me, (q) => changeRoster(q, sid, { version: expected, action }), db);
}
const row: SheetRow = {
  name: 'Ana Souza',
  classroom: '8º A',
  call_no: '07',
  registration: '001AB',
  line: 2,
};
const apply = (
  sid: string,
  rows: SheetRow[],
  mode: 'partial' | 'complete' = 'partial',
  deactivate = 0,
) => act(sid, { type: 'import', rows, mode, deactivate });
beforeAll(async () => {
  db = process.env.URNA_TEST_PG_BIN
    ? await (await import('../../../tests/postgres')).freshPostgres(process.env.URNA_TEST_PG_BIN)
    : await embedded();
});
afterAll(async () => db?.close());
describe('planilhas e cadastro permanente', () => {
  it('lê CSV em português com zeros e letras, incluindo campos entre aspas', () => {
    const result = parseSheet(
      'Lista.csv',
      new TextEncoder().encode('Nome;Turma;Matrícula;Nº de chamada\r\n"Ana; Souza";8º A;001AB;07\r\n')
        .buffer,
    );
    expect(result.rows).toEqual([{ ...row, name: 'Ana; Souza' }]);
    expect(() => parseSheet('teste.csv', new TextEncoder().encode('Nome;RA\nA;1').buffer)).toThrow(
      /Turma/,
    );
  });
  it.each(['xls', 'xlsx'] as const)('lê %s com RA formatado e mantém os zeros exibidos', (ext) => {
    const wb = utils.book_new(),
      ws = utils.aoa_to_sheet([
        ['Nome do aluno', 'Turma', 'RA', 'Chamada'],
        ['Ana Souza', '8º A', 123, '07'],
      ]);
    ws.C2.z = '00000';
    utils.book_append_sheet(wb, ws, 'Turmas');
    const buffer = write(wb, { bookType: ext, type: 'array' });
    expect(parseSheet('Teste.' + ext, buffer).rows).toEqual([{ ...row, registration: '00123' }]);
  });
  it('compara prévia e gravação com 800 estudantes, repetição, 30 mudanças e 770 inativações', async () => {
    const a = await school(),
      b = await school();
    const startB = await apply(b, [row]);
    const csv = [
      'Nome,Turma,RA,Chamada',
      ...Array.from({ length: 800 }, (_, i) =>
        [
          'Aluno ' + i,
          'Turma ' + Math.floor(i / 32),
          String(i + 1).padStart(6, '0'),
          (i % 32) + 1,
        ].join(','),
      ),
    ].join('\n');
    const { rows } = parseSheet('Alunos.csv', new TextEncoder().encode(csv).buffer);
    expect(rows[0].registration).toBe('000001');
    expect(preview([], rows, 'partial', false).counts.add).toBe(800);
    expect((await list(a)).students).toHaveLength(0);
    const saved = await apply(a, rows);
    expect(saved.students).toHaveLength(800);
    expect((await apply(a, rows)).version).toBe(saved.version);
    const changed = rows.slice(0, 30).map((r) => ({ ...r, classroom: '9º B' }));
    expect(preview(saved.students, changed, 'partial', false).counts.change).toBe(30);
    const partial = await apply(a, changed);
    expect(partial.students.filter((s) => s.classroom === '9º B')).toHaveLength(30);
    expect(
      partial.students.filter((s, i) => JSON.stringify(s) === JSON.stringify(saved.students[i])),
    ).toHaveLength(770);
    const full = preview(partial.students, changed, 'complete', false);
    expect(full.counts.disable).toBe(770);
    await expect(apply(a, changed, 'complete', 0)).rejects.toMatchObject({ status: 409 });
    expect((await list(a)).version).toBe(partial.version);
    const final = await apply(a, changed, 'complete', 770);
    expect(final.students.filter((s) => s.active)).toHaveLength(30);
    expect(final.students.map((s) => s.id)).toEqual(saved.students.map((s) => s.id));
    expect((await list(b)).version).toBe(startB.version);
    expect(await asUser(other, (q) => q('select * from students where school_id=$1', [a]), db)).toEqual(
      [],
    );
    await expect(asUser(other, (q) => roster(q, a), db)).rejects.toMatchObject({ status: 403 });
  });
  it('trata homônimos, associações explícitas, troca de turma e buscas', async () => {
    const id = await school();
    const first = { ...row, registration: '' },
      second = { ...first, call_no: '21', line: 3 };
    expect(preview([], [first, { ...second, call_no: '7' }], 'partial', false).counts.review).toBe(2);
    const saved = await apply(id, [first, second]);
    expect((await apply(id, [first, second])).version).toBe(saved.version);
    const original = saved.students.find((s) => s.call_no === '07')!;
    const moved = { ...first, classroom: '9º C', call_no: '12' };
    const change = preview(saved.students, [moved], 'complete', false);
    expect(change.counts.review).toBe(1);
    expect(change.counts.disable).toBe(0);
    expect(change.changes[0].candidates).toHaveLength(2);
    await expect(apply(id, [moved])).rejects.toMatchObject({ status: 400 });
    const result = await apply(id, [{ ...moved, target: original.id }]);
    expect(result.students.filter((s) => matches(s, 'Ana 9º C 12')).map((s) => s.id)).toEqual([
      original.id,
    ]);
    expect(result.students.find((s) => s.call_no === '21')?.classroom).toBe('8º A');
    expect(matches(row, '001ab')).toBe(true);
  });
  it('respeita a exigência local, edita, inativa, reativa e recusa uma prévia desatualizada', async () => {
    const id = await school(),
      old = await list(id);
    await act(id, { type: 'settings', required: true });
    await expect(act(id, { type: 'save', entry: fields(row) }, old.version)).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      act(id, { type: 'save', entry: { ...fields(row), registration: '' } }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(apply(id, [{ ...row, registration: '' }])).rejects.toMatchObject({ status: 400 });
    const s = (await act(id, { type: 'save', entry: fields(row) })).students[0];
    await act(id, { type: 'save', id: s.id, entry: { ...fields(s), classroom: '9º B' } });
    await act(id, { type: 'disable', id: s.id });
    const result = await apply(id, [row]);
    expect(result.students).toEqual([s]);
    expect(preview([], [row, { ...row, line: 3 }], 'partial', false).counts.review).toBe(2);
  });
});

it('guarda formato somente na escola e na mesma transação, inclusive sem mudanças', async () => {
  const a = await school(),
    b = await school();
  await apply(a, [row]);
  const format = {
    signature: 'a'.repeat(64),
    columns: { name: 0, registration: 1, call_no: 2, classroom: -1, digit: -1, status: 3 },
  };
  const send = {
    type: 'import',
    format,
    rows: [row],
    mode: 'partial',
    deactivate: 0,
  } satisfies RosterCommand;
  await expect(act(a, { ...send, mode: 'complete' })).rejects.toMatchObject({ status: 400 });
  await expect(act(a, { ...send, rows: [row, row] })).rejects.toMatchObject({ status: 400 });
  expect((await list(a)).formats).toEqual([]);
  expect((await act(a, send)).formats).toEqual([format]);
  const updated = { ...format, columns: { ...format.columns, call_no: -1 } };
  expect((await act(a, { ...send, format: updated })).formats).toEqual([updated]);
  expect((await list(b)).formats).toEqual([]);
  expect(await asUser(other, (q) => q('select * from import_formats'), db)).toEqual([]);
  await expect(
    act(a, { ...send, format: { ...format, columns: { ...format.columns, registration: 0 } } }),
  ).rejects.toMatchObject({ status: 400 });
  expect((await list(a)).formats).toEqual([updated]);
});

it('relê a turma da SED sem duplicar matrículas, alterar transferidos ou inativar outras turmas', async () => {
  const id = await school();
  const initial = await apply(id, [
    row,
    { ...row, name: 'Aluno preservado', registration: '002X', line: 3 },
  ]);
  const file =
    'Nome do Aluno;RA;Dig. RA;Situação do Aluno\nExemplo um;001;X;Ativo\nAluno preservado;002;X;Transferido\nExemplo três;003;4;ATIVA';
  const { rows } = parseSheet('SED.csv', new TextEncoder().encode(file).buffer, '7º B');
  const action = {
    type: 'import',
    mode: 'partial',
    restricted: true,
    rows,
    deactivate: 0,
  } satisfies RosterCommand;
  await expect(act(id, { ...action, mode: 'complete', deactivate: 2 })).rejects.toMatchObject({
    status: 400,
  });
  const saved = await act(id, action);
  expect(saved.students).toHaveLength(4);
  expect(saved.students).toEqual(expect.arrayContaining(initial.students));
  expect((await act(id, action)).version).toBe(saved.version);
});
