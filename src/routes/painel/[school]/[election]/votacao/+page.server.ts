import { asUser } from '../../../../../lib/server/db';
import { station, stationView } from '../../../../../lib/server/polling';
import { identifier } from '../../../../../lib/server/validation';
import { user } from '../../../../../lib/server/portal';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async (e) => ({
  initial: await asUser(user(e), async (q) =>
    stationView(await station(q, identifier(e.params.school), identifier(e.params.election))),
  ),
});
