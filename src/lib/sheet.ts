import { read, utils } from '@e965/xlsx';
import { clean, fold, type SheetRow } from './students';
import {
  columnKey,
  keys,
  fieldsOf,
  mappingIssue,
  type Field,
  type Columns,
  type SheetInfo,
  type Format,
} from './columns';

const aliases: Record<Field, string[]> = {
  name: [
    'nome',
    'nomecompleto',
    'nomedoaluno',
    'nomedoestudante',
    'aluno',
    'estudante',
    'nomealuno',
    'nomedoalunocompleto',
    'nomeestudante',
    'alunoa',
    'nomecivil',
    'discente',
  ],
  classroom: [
    'turma',
    'classe',
    'serieturma',
    'anoturma',
    'nometurma',
    'nomedaturma',
    'saladeaula',
    'sala',
    'classealuno',
    'anoclasse',
    'serieclasse',
  ],
  registration: [
    'ra',
    'matricula',
    'registrodoaluno',
    'registro',
    'raoumatricula',
    'ramatricula',
    'numerodamatricula',
    'nmatricula',
    'nomatricula',
    'matriculadoaluno',
    'registroacademico',
    'raaluno',
    'registroacademicoescolar',
  ],
  digit: [
    'digra',
    'digitora',
    'digitodora',
    'dvra',
    'radv',
    'digito',
    'dv',
    'digitoverificador',
    'digitoverificadordora',
  ],
  call_no: [
    'chamada',
    'nchamada',
    'nodechamada',
    'nochamada',
    'ndechamada',
    'numerodechamada',
    'numerodachamada',
    'numerochamada',
    'numchamada',
    'nrodachamada',
  ],
  status: [
    'situacaodoaluno',
    'situacaodamatricula',
    'situacao',
    'situacaoaluno',
    'status',
    'statusdoaluno',
  ],
};
const excluded =
  /^(?:data(?:de)?nasc|nascimento|dtnasc|email|correioeletronico|telefone|cpf|celular|endereco)/;
const maxRows = 5000,
  searchRows = 32;
function readTable(name: string, buffer: ArrayBuffer) {
  if (buffer.byteLength > 5 * 1024 * 1024) throw Error('Escolha uma planilha de até 5 MB.');
  if (!/\.(csv|xlsx|xls)$/i.test(name)) throw Error('Use um arquivo CSV, XLS ou XLSX.');
  const csv = /\.csv$/i.test(name);
  let content: ArrayBuffer | string = buffer;
  if (csv) {
    try {
      content = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      content = new TextDecoder('windows-1252').decode(buffer);
    }
  }
  const workbook = read(content, {
    type: csv ? 'string' : 'array',
    raw: true,
    cellText: true,
    sheetRows: maxRows + searchRows + 1,
    cellFormula: true,
    sheets: 0,
  });
  const sheetName = workbook.SheetNames[0],
    sheet = workbook.Sheets[sheetName];
  if (!sheet?.['!ref']) throw Error('A primeira aba está vazia.');
  const range = utils.decode_range(sheet['!fullref'] ?? sheet['!ref']);
  if (range.e.r >= maxRows + searchRows || range.e.c >= 100)
    throw Error('Use uma planilha de até 5.000 estudantes e 100 colunas.');
  const table = utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
    blankrows: true,
  });
  let best = 0,
    header = -1;
  for (const [i, row] of table.slice(0, searchRows).entries()) {
    const cells = row.map((v) => columnKey(String(v)));
    const hits = keys.filter((k) => cells.some((v) => aliases[k].includes(v)));
    const many = cells.filter(Boolean).length >= 2;
    // Priorize combinações de campos. Um título isolado como "Aluno" pode vir antes da tabela.
    const score =
      (hits.length >= 2 ? 12 : 0) + (many ? 5 : 0) + (hits.includes('name') ? 2 : 0) + hits.length * 2;
    if (score > best || (header < 0 && cells.some(Boolean))) {
      best = score;
      header = i;
    }
  }
  if (header < 0 || header >= table.length - 1)
    throw Error('Não encontramos um cabeçalho com estudantes na primeira aba.');
  const headers = table[header].map((v) => clean(String(v)));
  const normalized = headers.map(columnKey);
  const ambiguous: Field[] = [];
  const columns = fieldsOf((k) => {
    const matches = normalized.flatMap((v, i) => (aliases[k].includes(v) ? [i] : []));
    if (matches.length > 1) ambiguous.push(k);
    return matches.length === 1 ? matches[0] : -1;
  });
  const sed =
    normalized.includes('situacaodoaluno') &&
    normalized.includes('ra') &&
    (normalized.includes('digra') ||
      normalized.includes('digitora') ||
      normalized.includes('nomedoaluno'));
  if (sed && columns.status < 0)
    throw Error('Há mais de uma coluna de situação. Confira o arquivo da SED.');
  const source = csv ? name : name + ' · ' + sheetName;
  const present = normalized.filter(Boolean);
  const duplicate = present.length !== new Set(present).size;
  const info: SheetInfo = {
    source,
    duplicate,
    headers: headers.map((v, i) => (excluded.test(normalized[i]) ? '' : v)),
    columns,
    ambiguous,
    sed,
    signature: '',
    restored: false,
  };
  return { info, table, sheet, range, header, normalized };
}
export type Table = ReturnType<typeof readTable>;

// A posição canônica é independente da ordem física das colunas.
// Cabeçalhos repetidos exigem revisão e nunca geram uma preferência ambígua.
function orderOf(t: Table) {
  return t.normalized
    .map((_, i) => i)
    .filter((i) => t.normalized[i])
    .sort((a, b) => (t.normalized[a] < t.normalized[b] ? -1 : 1));
}
export async function inspectSheet(name: string, buffer: ArrayBuffer, formats: Format[] = []) {
  const t = readTable(name, buffer);
  const { info, normalized } = t;
  const order = orderOf(t),
    schema = order.map((i) => normalized[i]);
  if (schema.length && !info.duplicate && globalThis.crypto?.subtle) {
    const bytes = new TextEncoder().encode(JSON.stringify(schema));
    info.signature = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    const saved = formats.find((f) => f.signature === info.signature);
    if (saved) {
      const columns = fieldsOf((k) => (saved.columns[k] < 0 ? -1 : order[saved.columns[k]]));
      if (
        keys.every((k) => columns[k] === -1 || !!info.headers[columns[k]]) &&
        !mappingIssue(columns, false) &&
        (!info.sed || columns.status === info.columns.status)
      ) {
        info.columns = columns;
        info.restored = true;
        info.ambiguous = [];
      }
    }
  }
  return t;
}
export function extractSheet(t: Table, columns: Columns, classroom = '') {
  const { info, table, sheet, range, header } = t;
  if (keys.some((k) => columns[k] >= 0 && !info.headers[columns[k]]))
    throw Error('Escolha uma coluna disponível.');
  const problem = mappingIssue(columns, false);
  if (problem) throw Error(problem);
  if (info.sed && columns.status !== info.columns.status)
    throw Error('Confira a situação dos estudantes da SED.');
  if (columns.classroom < 0 && !clean(classroom))
    throw Error('Turma ausente. Selecione ou crie uma turma.');
  const rows: SheetRow[] = [];
  let skipped = 0;
  for (let i = header + 1; i < table.length; i++) {
    const line = range.s.r + i + 1;
    function cell(k: Field) {
      const index = columns[k];
      if (index < 0 || !info.headers[index]) return '';
      const x = sheet[utils.encode_cell({ r: line - 1, c: range.s.c + index })];
      if (x?.f || x?.t === 'e')
        throw Error('Na linha ' + line + ', substitua a fórmula ou o erro pelo valor final.');
      return clean(String(table[i][index] ?? ''));
    }
    if (
      !keys.some(
        (k) =>
          columns[k] >= 0 &&
          (clean(String(table[i][columns[k]] ?? '')) ||
            sheet[utils.encode_cell({ r: line - 1, c: range.s.c + columns[k] })]?.f),
      )
    )
      continue;
    if (columns.status >= 0 && !['ativo', 'ativa'].includes(fold(cell('status')))) {
      skipped++;
      continue;
    }
    const name = cell('name'),
      registration = cell('registration'),
      digit = cell('digit'),
      call_no = cell('call_no');

    if (digit && !registration) throw Error('Na linha ' + line + ', há um dígito sem RA.');
    rows.push({
      line,
      name,
      classroom: columns.classroom < 0 ? clean(classroom) : cell('classroom'),
      registration: registration + digit,
      call_no,
    });
    if (rows.length > maxRows) throw Error('Use até 5.000 estudantes.');
  }
  if (!rows.length)
    throw Error(
      skipped
        ? 'Nenhum estudante ativo neste arquivo. O cadastro foi preservado.'
        : 'Inclua pelo menos um estudante.',
    );
  const order = orderOf(t);
  const format =
    info.signature && keys.every((k) => columns[k] < 0 || order.includes(columns[k]))
      ? { signature: info.signature, columns: fieldsOf((k) => order.indexOf(columns[k])) }
      : undefined;
  return { source: info.source, rows, skipped, format };
}
export function parseSheet(name: string, buffer: ArrayBuffer, classroom = '') {
  const t = readTable(name, buffer);
  if (t.info.ambiguous.length) throw Error('Confira as colunas equivalentes.');
  return extractSheet(t, t.info.columns, classroom);
}
