import { expect, it } from 'vitest';
import { canSubmit } from './availability';
import { indexRoll } from './students';
it('permite iniciar e confirmar apenas com urna disponível, conectada e fora do intervalo', () => {
  for (const open of [true, false])
    for (const offline of [true, false])
      for (const wait of [true, false]) {
        expect(canSubmit(open, offline, wait)).toBe(open && !offline && !wait);
      }
});
it('busca na chamada por termos em qualquer ordem, turma, presença e identificadores com zeros', () => {
  const rows = Array.from({ length: 800 }, (_, n) => ({
    name: 'Estudante José ' + (n + 1),
    registration: 'RA' + String(n + 1).padStart(4, '0'),
    call_no: String((n % 40) + 1),
    classroom: 'Turma ' + Math.floor(n / 40),
    present: n === 1,
  }));
  const search = indexRoll(rows);
  expect(search('ra0800 José 40')).toEqual([rows[799]]);
  expect(search('  JOSE   RA0002 ', 'Turma 0', 'yes')).toEqual([rows[1]]);
  expect(search('', 'Turma 0', 'no')).toHaveLength(39);
  expect(search('ra0800', 'Turma 0')).toHaveLength(0);
  expect(search('')).toHaveLength(800);
});
