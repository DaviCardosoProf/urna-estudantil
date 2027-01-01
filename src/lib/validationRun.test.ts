import { describe, expect, it } from 'vitest';
import { readPairingCode } from './polling';
import {
  assessment,
  encodeReport,
  readReport,
  reportCSV,
  type TestReport,
  validity,
} from './validationRun';

const sec = 1_799_999_990;
const now = sec * 1000;
const sample: TestReport = {
  id: 'ABC12345',
  group: sec,
  code: '038172',
  revision: 1,
  at: sec,
  passed: 3,
  slowest: 430,
  sound: 1,
  recovery: 2,
};
const payload = encodeReport(sample);

describe('Ensaio de equipamentos', () => {
  it('identifica uma rodada pelo código aleatório e aceita apenas revisões positivas', () => {
    expect(readReport(encodeReport({ ...sample, code: '123' }), now)).toBeUndefined();
    expect(readReport(encodeReport({ ...sample, revision: 0 }), now)).toBeUndefined();
    expect(readReport(encodeReport({ ...sample, code: undefined }), now)).toBeUndefined();
  });
  it('separa QR de teste, convite e autorização de urna', () => {
    expect(readReport(payload, now)).toEqual(sample);
    expect(readPairingCode(payload)).toBeUndefined();
    expect(readReport('URNA1:ABCDEF23', now)).toBeUndefined();
    expect(readReport('/validacao?grupo=1234', now)).toBeUndefined();
    expect(readPairingCode('URNA1:ABCDEF23')).toBe('ABCDEF23');
  });
  it('recusa leituras expiradas, futuras ou fora do formato', () => {
    expect(readReport(payload, now + 1000 * (validity + 1))).toBeUndefined();
    expect(readReport(payload, now - 6000)).toBeUndefined();
    for (const patch of [
      { id: '=1+1' },
      { id: 'AAA;22AA' },
      { passed: 4 },
      { slowest: 30001 },
      { slowest: -1 },
    ])
      expect(readReport(encodeReport({ ...sample, ...patch }), now)).toBeUndefined();
    expect(readReport(payload + ':9', now)).toBeUndefined();
  });
  it('exige as três respostas, áudio ouvido e retorno de uma queda para conferir o grupo', () => {
    const result = (patch: Partial<TestReport>) => assessment({ ...sample, ...patch });
    expect(result({ at: sec + 3 })).toBe('Fora do horário');
    expect(result({ passed: 2 })).toBe('Rever rede');
    expect(result({ slowest: 1501 })).toBe('Rede lenta');
    expect(result({ sound: 0 })).toBe('Ouvir sons');
    expect(result({ sound: 2 })).toBe('Rever áudio');
    expect(result({ recovery: 0 })).toBe('Verificar retomada');
    expect(result({ recovery: 1 })).toBe('Falta testar a queda');
    expect(result({ at: sec + 2, slowest: 1500 })).toBe('Conferido');
  });
  it('exporta os diagnósticos e diferencia medição avulsa e simulação', () => {
    const csv = reportCSV([
      sample,
      { ...sample, id: '11111111', group: 0, code: undefined, revision: undefined, recovery: 1 },
    ]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(
      csv
        .trim()
        .split('\r\n')
        .map((l) => l.split(';').length),
    ).toEqual([9, 9, 9]);
    expect(csv).toContain('Após queda;Conferido');
    expect(csv).toContain('Individual;');
    expect(csv).toContain('Simulada;Falta testar a queda');
  });
});
