import { error, redirect } from '@sveltejs/kit';
import {
  panelDemo,
  example,
  device,
  deviceKey,
  deviceName,
  markDemo,
} from '../../../lib/server/rehearsal';
import type { Actions, PageServerLoad } from './$types';
export const load: PageServerLoad = async ({ url }) => ({ schools: await panelDemo(url) });
export const actions: Actions = {
  default: async (e) => {
    const form = await e.request.formData();
    const { db, item } = await example(e.url, form.get('school'));
    const action = form.get('action');
    if (action === 'enter') {
      const path = '/urna/teste/' + item.slug;
      const key = await device(db, item, deviceKey(e, item.slug));
      e.cookies.set(deviceName(item.slug), key, {
        path: '/urna/teste',
        sameSite: 'strict',
        httpOnly: true,
        secure: e.url.protocol === 'https:',
      });
      redirect(303, path + (form.has('loss') ? '?falha=1' : ''));
    }
    if (action === 'pause' || action === 'resume') {
      const [updated] = await db.transaction((q) =>
        q('update urna.voting_rounds set phase=$1 where id=$2 and phase=$3 returning id', [
          action === 'pause' ? 'paused' : 'open',
          item.round,
          action === 'pause' ? 'open' : 'paused',
        ]),
      );
      return { changed: !!updated };
    }
    if (action === 'mark') {
      await markDemo(db, item, form.get('id'), form.get('present'));
      return { changed: true };
    }
    error(400);
  },
};
