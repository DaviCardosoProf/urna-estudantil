import { fold } from './students';

export const titles = {
  name: 'Nome do aluno',
  classroom: 'Turma',
  registration: 'RA ou matrícula',
  digit: 'Dígito do RA',
  call_no: 'Nº de chamada',
  status: 'Situação',
};
export type Field = keyof typeof titles;
export const keys = Object.keys(titles) as Field[];
export type Columns = Record<Field, number>;
export type Format = { signature: string; columns: Columns };
export type SheetInfo = {
  source: string;
  headers: string[];
  sed: boolean;
  restored: boolean;
  columns: Columns;
  ambiguous: Field[];
  duplicate: boolean;
  signature: string;
};
export const fieldsOf = (fn: (field: Field) => number) =>
  Object.fromEntries(keys.map((k) => [k, fn(k)])) as Columns;
export function columnKey(s: string) {
  return fold(s).replace(/[^a-z0-9]/g, '');
}
export function uniqueMapping(cols: Columns) {
  const used = Object.values(cols).filter((i) => i >= 0);
  return new Set(used).size === used.length;
}
export function mappingIssue(cols: Columns, required: boolean) {
  if (cols.name < 0) return 'Escolha a coluna com o nome dos estudantes.';
  if (required && cols.registration < 0) return 'Esta escola exige a coluna de RA ou matrícula.';
  if (cols.digit >= 0 && cols.registration < 0) return 'Indique a coluna do RA para usar o dígito.';
  if (!uniqueMapping(cols)) return 'Use cada coluna apenas uma vez.';
  return '';
}
export function partialOnly(cols: Columns) {
  return cols.classroom < 0 || cols.status >= 0;
}
