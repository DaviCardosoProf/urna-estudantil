import { error } from '@sveltejs/kit';
import type { Query } from './db';
import type { Attendance } from '../access';
import { prioritize, type Edition } from '../navigation';
import type { Station } from '../polling';
import { view, requireOwner } from './portal';
import { station } from './polling';

// O objeto da estação contém o placar e, após a conferência, relatórios completos.
// Nunca repassar esse objeto ou um relatório inteiro na navegação da escola.
export function indicators(info: Station) {
  const t = info.totals ?? info.reports?.at(-1);
  const devices = info.terminals?.filter((d) => d.enabled) ?? [];
  const r = info.ready;
  return {
    totals: t ? { eligible: t.eligible, present: t.present, received: t.received } : null,
    number: info.number,
    mode: info.mode,
    waiting: !!info.waiting,
    canMark: info.attendanceOpen,
    nextMode: info.nextMode,
    devices: devices.length,
    online: devices.filter((d) => d.online).length,
    deviceName: devices.length === 1 ? devices[0].label : null,
    ready: r
      ? { eligible: r.eligible, missing: r.missing, approved: r.approved, pending: r.pending }
      : null,
  };
}

export async function overview(
  q: Query,
  schoolId: string | undefined,
  editionId: string | null,
  explicitSchool: boolean,
  home: boolean,
) {
  const data = await view(q, schoolId);
  if (explicitSchool && data.school?.id !== schoolId) error(403, 'Você não tem acesso a esta escola.');
  const elections: Edition[] = data.elections;
  const selected: Edition | null = editionId
    ? (elections.find((e) => e.id === editionId) ?? null)
    : prioritize(elections);
  if (editionId && !selected) error(403, 'Você não tem acesso a esta eleição.');
  const active = elections.find((e) => e.phase === 'open');
  let state: Station | undefined;
  if (active && data.school) {
    const live = await station(q, data.school.id, active.id);
    active.paused = live.phase === 'paused';
    active.legacy = !live.round;
    if (selected === active) state = live;
  }
  if (home && selected && data.school && !state) {
    state = await station(q, data.school.id, selected.id);
    selected.legacy = selected.phase === 'closed' && !state.round;
  }
  return { ...data, elections, selected, summary: home && state ? indicators(state) : null };
}

// Compatibilidade com as chamadas anteriores à inclusão de turnos.
export async function legacyAttendance(q: Query, school: string, election: string) {
  await requireOwner(q, school, election);
  return q<Attendance>(
    'select id,election_id,name,present from attendance where school_id=$1 and election_id=$2 and round_id is null order by name,id',
    [school, election],
  );
}
