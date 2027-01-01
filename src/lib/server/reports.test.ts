import { expect, it } from 'vitest';
import { exportPresence } from './reports';
import type { ReportRound } from '../reports';

const round: ReportRound = {
  id: 'turno',
  mode: 'first',
  number: 1,
  eligible: 2,
  present: 1,
  received: 1,
  confirmed: '2026-12-30',
};
const rows = [
  { name: 'Ágata "Luz"; Silva', call_no: '1', registration: '', classroom: '8º B', present: true },
  { name: '=nome', call_no: '2', registration: '', classroom: '8º B', present: false },
];
it('protege células de planilha, mantém caracteres e informa a situação do turno', () => {
  const csv = exportPresence('presencas.csv', round, rows);
  expect(csv[0]).toBe('\uFEFF');
  expect(csv).toContain('"Ágata ""Luz""; Silva"');
  expect(csv).toContain('"\'=nome"');
  expect(csv).toContain('"Consolidada"');
  expect(csv.split('\r\n')).toHaveLength(4);
  expect(exportPresence('presencas.csv', { ...round, confirmed: undefined }, rows)).toContain(
    'Provisória',
  );
});
it('exporta apenas os totais da chamada por turma e mantém a vírgula decimal', () => {
  const csv = exportPresence('participacao.csv', round, rows);
  expect(csv).toContain('"8º B";"2";"1";"1";"50,00%"');
  expect(csv).not.toContain('Ágata');
});
