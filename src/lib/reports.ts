import type { Entry } from './students';
import type { Report } from './results';
import { roundName } from './results';

export type ReportRound = Pick<
  Report,
  'id' | 'number' | 'mode' | 'eligible' | 'present' | 'received'
> & {
  confirmed?: string;
  outcome?: Report['outcome'];
};
export type Presence = Entry & { present: boolean };
export const roundLabel = (r: ReportRound) => roundName(r.mode, r.number);
export function byClass(rows: Presence[]) {
  const groups = new Map<string, { name: string; eligible: number; present: number }>();
  for (const student of rows) {
    let c = groups.get(student.classroom);
    if (!c) {
      c = { name: student.classroom, eligible: 0, present: 0 };
      groups.set(student.classroom, c);
    }
    c.eligible++;
    if (student.present) c.present++;
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
}
export function reportBase(school: string, election: string) {
  return '/painel/' + school + '/' + election + '/relatorios/';
}
