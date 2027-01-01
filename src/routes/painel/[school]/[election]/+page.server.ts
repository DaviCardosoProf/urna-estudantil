import { asUser } from '../../../../lib/server/db';
import { user } from '../../../../lib/server/portal';
import { identifier } from '../../../../lib/server/validation';
import { preparation } from '../../../../lib/server/preparation';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = (e) => {
  const sid = identifier(e.params.school),
    eid = identifier(e.params.election);
  return asUser(user(e), (q) => preparation(q, sid, eid));
};
