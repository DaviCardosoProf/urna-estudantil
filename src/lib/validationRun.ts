// Mensagens públicas, sem poder de autorização. As horas usam o relógio do servidor.
export const groupWait = 150;
export const validity = 2 * 3600;
export type TestReport = {
  id: string;
  group: number;
  code?: string;
  revision?: number;
  at: number;
  passed: number;
  slowest: number;
  sound: 0 | 1 | 2;
  recovery: 0 | 1 | 2;
};
export function encodeReport(r: TestReport) {
  const base = ['UE-TESTE', 1, r.id, r.group, r.at, r.passed, r.slowest, r.sound, r.recovery].join(':');
  return r.code ? base + ':' + r.code + ':' + r.revision : base;
}
export function readReport(text: string, now: number) {
  const m =
    /^UE-TESTE:1:([A-F0-9]{8}):(0|\d{10}):(\d{10}):([0-3]):(\d{1,5}):([012]):([012])(?::(\d{6}):([1-9]\d{0,9}))?$/.exec(
      text,
    );
  if (!m) return;
  const report: TestReport = {
    id: m[1],
    group: +m[2],
    at: +m[3],
    ...(m[8] ? { code: m[8], revision: +m[9] } : {}),
    passed: +m[4],
    slowest: +m[5],
    sound: Number(m[6]) as TestReport['sound'],
    recovery: Number(m[7]) as TestReport['recovery'],
  };
  if (Boolean(report.group) !== Boolean(report.code)) return;
  if (now / 1000 - report.at > validity || report.at > now / 1000 + 5 || report.slowest > 30000) return;
  return report;
}
export const punctual = (r: TestReport) => r.group === 0 || Math.abs(r.at - r.group) <= 2;
export const goodNetwork = (r: TestReport) => r.passed === 3 && r.slowest <= 1500;
export function assessment(r: TestReport) {
  if (!punctual(r)) return 'Fora do horário';
  if (!goodNetwork(r)) return r.passed === 3 ? 'Rede lenta' : 'Rever rede';
  if (r.sound !== 1) return r.sound === 2 ? 'Rever áudio' : 'Ouvir sons';
  if (!r.recovery) return 'Verificar retomada';
  return r.recovery === 1 ? 'Falta testar a queda' : 'Conferido';
}
export function reportCSV(rows: TestReport[]) {
  const lines = [
    'Aparelho;Grupo;Início agendado (UTC);Medição (UTC);Respostas de 3;Maior tempo (ms);Som;Retomada;Resultado',
  ];
  for (const r of rows) {
    lines.push(
      [
        'Urna ' + r.id,
        r.code ? 'Grupo ' + r.code : 'Individual',
        r.group ? new Date(r.group * 1000).toISOString() : 'Individual',
        new Date(r.at * 1000).toISOString(),
        r.passed,
        r.slowest,
        ['Pendente', 'Ouvido', 'Inaudível'][r.sound],
        ['Pendente', 'Simulada', 'Após queda'][r.recovery],
        assessment(r),
      ].join(';'),
    );
  }
  return '\ufeff' + lines.join('\r\n') + '\r\n';
}

const probeOptions = { cache: 'no-store', credentials: 'omit', redirect: 'error' } as const;
export async function clockProbe(index = 0) {
  const begin = performance.now();
  const response = await fetch('/validacao/rede?p=' + index, {
    ...probeOptions,
    signal: AbortSignal.timeout(6000),
  });
  const at = Number(response.headers.get('x-urna-hora'));
  if (response.status !== 204 || !Number.isSafeInteger(at) || at < 1e12)
    throw Error('Sem resposta da Urna');
  const elapsed = Math.max(1, Math.round(performance.now() - begin));
  return { at, elapsed, official: response.headers.get('x-urna-servico') === 'oficial' };
}
export async function measure(official: boolean) {
  const start = performance.now();
  const checks = await Promise.allSettled([
    clockProbe(1),
    clockProbe(2),
    official
      ? fetch('/saude', { ...probeOptions, signal: AbortSignal.timeout(9500) }).then((r) => {
          if (r.status !== 204) throw Error('Serviço indisponível');
          return { elapsed: Math.max(1, Math.round(performance.now() - start)), at: 0 };
        })
      : clockProbe(3),
  ]);
  const results = checks.flatMap((c) => (c.status === 'fulfilled' ? [c.value] : []));
  return {
    passed: results.length,
    slowest: Math.min(30000, Math.max(0, ...results.map((r) => r.elapsed))),
    at: results.find((r) => r.at)?.at,
  };
}
export async function simulateReturn() {
  const key = 'ue-validacao:pendente';
  const marker = crypto.randomUUID();
  try {
    sessionStorage.setItem(key, marker);
    // Descarta a resposta no cliente e só libera o teste após uma segunda consulta.
    const first = await fetch('/validacao/rede?p=4', {
      ...probeOptions,
      signal: AbortSignal.timeout(6000),
    });
    if (first.status !== 200 || !first.headers.has('x-urna-hora')) return false;
    await first.body?.cancel();
    await clockProbe(5);
    return sessionStorage.getItem(key) === marker;
  } catch {
    return false;
  } finally {
    try {
      sessionStorage.removeItem(key);
    } catch {}
  }
}
