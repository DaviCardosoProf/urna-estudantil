import { asUser } from '../../lib/server/db';
import { user } from '../../lib/server/portal';
import { identifier } from '../../lib/server/validation';
import { overview } from '../../lib/server/overview';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async (event) => {
  const me = user(event);
  event.depends('urna:painel');
  const params = event.url.searchParams;
  const school = event.params.school ?? params.get('escola');
  const edition = event.params.election ?? params.get('eleicao');
  const sid = school ? identifier(school) : event.cookies.get('school');
  const eid = edition ? identifier(edition) : null;
  const home = event.url.pathname === '/painel';
  const context = await asUser(me, (q) => overview(q, sid, eid, !!school, home));
  return { portal: { ...context, me, local: !event.locals.supabase } };
};
