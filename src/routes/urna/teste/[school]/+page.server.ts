import { redirect } from '@sveltejs/kit';
import { example, deviceKey } from '../../../../lib/server/rehearsal';
import { deviceHash } from '../../../../lib/server/vote';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async (e) => {
  const { db, item } = await example(e.url, e.params.school);
  const key = deviceKey(e, item.slug);
  if (
    !key ||
    !(
      await db.transaction((q) =>
        q(
          'select 1 from urna.voting_devices where token_hash=$1 and school_id=$2 and election_id=$3 and enabled',
          [deviceHash(key), item.school, item.election],
        ),
      )
    ).length
  )
    redirect(303, '/urna/teste');
  return { name: item.name, slug: item.slug, loss: e.url.searchParams.get('falha') === '1' };
};
