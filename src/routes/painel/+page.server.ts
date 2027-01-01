import { redirect, error } from '@sveltejs/kit';
import { asUser } from '../../lib/server/db';
import { user, applyChange } from '../../lib/server/portal';
import { legacyAttendance } from '../../lib/server/overview';
import { archiveSummary, reportRounds, rollForReport } from '../../lib/server/reports';
import { identifier } from '../../lib/server/validation';
import { logout } from '../../lib/server/auth';
import type { Actions, PageServerLoad } from './$types';
export const load: PageServerLoad = async (e) => {
  const { portal } = await e.parent();
  const section = e.url.searchParams.get('secao');
  const { school, selected } = portal;
  const attendance =
    school && selected?.legacy && (section === 'participacao' || section === 'eleitores')
      ? await asUser(user(e), (q) => legacyAttendance(q, school.id, selected.id))
      : [];
  const turn = e.url.searchParams.get('turno');
  const nominal = e.url.searchParams.get('lista') === '1';
  const reports =
    school && selected && selected.phase !== 'draft' && section === 'relatorios'
      ? await asUser(user(e), async (q) => {
          const rounds = await reportRounds(q, school.id, selected.id);
          const id = turn === null ? rounds.at(-1)?.id : identifier(turn);
          const current = rounds.find((r) => r.id === id);
          if (!current && (turn !== null || nominal)) error(404, 'Turno indisponível.');
          return {
            rounds,
            current,
            rows: nominal && current ? await rollForReport(q, school.id, selected.id, current) : null,
          };
        })
      : null;
  const archive =
    school && section === 'historico'
      ? await asUser(user(e), (q) => archiveSummary(q, school.id))
      : null;
  return { attendance, reports, archive };
};
export const actions: Actions = {
  update: applyChange,
  logout: async (e) => {
    await logout(e);
    redirect(303, '/');
  },
};
