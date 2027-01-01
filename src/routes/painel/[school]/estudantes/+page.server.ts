import { asUser } from '../../../../lib/server/db';
import { identifier } from '../../../../lib/server/validation';
import { roster } from '../../../../lib/server/roster';
import { user } from '../../../../lib/server/portal';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async (e) => {
  const school = identifier(e.params.school);
  const back = e.url.searchParams.get('eleicao');
  return {
    back: back ? identifier(back) : null,
    initial: await asUser(user(e), (q) => roster(q, school)),
    importing: e.url.searchParams.has('importar'),
    local: !e.locals.supabase,
  };
};
