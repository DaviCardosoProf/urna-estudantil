import { error } from '@sveltejs/kit';
import { type Presence, type ReportRound, roundLabel, byClass } from '../reports';
import type { Query } from './db';
import { station, attendance } from './polling';
import { requireOwner } from './portal';
import { fold } from '../students';

// Uma consulta para todo o histórico. Não carregue as listas nominais no painel.
export async function archiveSummary(q: Query, school: string) {
  const last = await q<
    Pick<ReportRound, 'id' | 'number' | 'mode' | 'present' | 'eligible' | 'outcome'> & {
      election: string;
    }
  >(
    `select e.id as election, r.id, r.number, r.mode, r.present, r.eligible, r.outcome
   from elections e cross join lateral (
     select * from report_index(e.school_id,e.id) order by number desc limit 1
   ) r where e.school_id=$1 and e.phase='archived'`,
    [school],
  );
  return Object.fromEntries(last.map((r) => [r.election, r]));
}

export async function reportRounds(q: Query, sid: string, eid: string) {
  await requireOwner(q, sid, eid);
  const current = await station(q, sid, eid);
  const rounds = await q<ReportRound>('select * from report_index($1,$2)', [sid, eid]);
  if (
    current.attendanceOpen &&
    current.round &&
    current.totals &&
    !rounds.some((r) => r.id === current.round)
  ) {
    rounds.push({
      id: current.round,
      number: current.number!,
      mode: current.mode ?? 'first',
      ...current.totals,
    });
  }
  return rounds;
}

export async function rollForReport(q: Query, sid: string, eid: string, round: ReportRound) {
  const rows: Presence[] = round.confirmed
    ? await q<Presence>('select * from historical_roll($1,$2,$3)', [sid, eid, round.id])
    : (await attendance(q, sid, eid, round.id)).map(
        ({ name, classroom, call_no, registration, present }) => ({
          name,
          classroom,
          call_no,
          registration,
          present,
        }),
      );
  if (
    rows.length !== round.eligible ||
    (round.confirmed && rows.filter((r) => r.present).length !== round.present)
  )
    error(409, 'Os dados da chamada não conferem com o turno. Atualize e tente de novo.');
  // Só mostra a matrícula quando a chamada e a turma não distinguem homônimos.
  const key = (r: Presence) => JSON.stringify([r.classroom, fold(r.name), r.call_no]);
  const seen = new Set<string>(),
    duplicates = new Set<string>();
  for (const r of rows) {
    const id = key(r);
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  const order = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
  return rows
    .map((r) => ({ ...r, registration: duplicates.has(key(r)) ? r.registration : '' }))
    .sort(
      (a, b) =>
        order.compare(a.classroom, b.classroom) ||
        order.compare(a.name, b.name) ||
        order.compare(a.call_no, b.call_no) ||
        order.compare(a.registration, b.registration),
    );
}

export async function confirmedResult(q: Query, sid: string, eid: string) {
  await requireOwner(q, sid, eid);
  const info = await station(q, sid, eid);
  const last = info.reports?.at(-1);
  if (!info.finished || !last || last.outcome === 'mismatch' || !info.reports || last.id !== info.round)
    error(409, 'O PDF está disponível apenas para um resultado confirmado.');
  return {
    school: info.name,
    title: info.title,
    year: info.year,
    rounds: info.reports,
    slates: info.slates?.map(({ id, number, name }) => ({ id, number, name })) ?? [],
    rules: info.rules,
  };
}
export type ConfirmedResult = Awaited<ReturnType<typeof confirmedResult>>;

function field(value: string | number) {
  let clean = String(value).replace(/[\r\n\t]/g, ' ');
  if (/^[\s\uFEFF]*[=+@-]/u.test(clean)) clean = "'" + clean;
  return '"' + clean.replaceAll('"', '""') + '"';
}

export function exportPresence(
  kind: 'participacao.csv' | 'presencas.csv',
  round: ReportRound,
  rows: Presence[],
) {
  const turn = [round.number, roundLabel(round), round.confirmed ? 'Consolidada' : 'Provisória'];
  const header = ['Rodada', 'Turno', 'Lista', 'Turma'];
  const lines =
    kind === 'participacao.csv'
      ? [
          [...header, 'Aptos', 'Presenças', 'Ausências', 'Participação'],
          ...byClass(rows).map((g) => [
            ...turn,
            g.name,
            g.eligible,
            g.present,
            g.eligible - g.present,
            ((g.present * 100) / g.eligible).toFixed(2).replace('.', ',') + '%',
          ]),
        ]
      : [
          [...header, 'Estudante', 'Nº de chamada', 'RA para homônimos', 'Presença'],
          ...rows.map((s) => [
            ...turn,
            s.classroom,
            s.name,
            s.call_no,
            s.registration,
            s.present ? 'Sim' : 'Não',
          ]),
        ];
  return '\uFEFF' + lines.map((line) => line.map(field).join(';')).join('\r\n') + '\r\n';
}
