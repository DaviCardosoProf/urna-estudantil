import { json, error } from '@sveltejs/kit';
import { example, deviceKey } from '../../../../../lib/server/rehearsal';
import { vote, voteCommand } from '../../../../../lib/server/vote';
import type { RequestHandler } from './$types';
export const POST: RequestHandler = async (e) => {
  if (e.request.headers.get('origin') !== e.url.origin) error(403);
  const { db, item } = await example(e.url, e.params.school);
  const key = deviceKey(e, item.slug);
  if (!key) return json({ error: 'denied' }, { status: 403 });
  if (e.request.headers.get('content-type')?.split(';')[0] !== 'application/json') error(415);
  const cmd = voteCommand.safeParse(await e.request.json().catch(() => null));
  if (!cmd.success) return json({ error: 'invalid' }, { status: 400 });
  const reply = await vote(db, item, key, cmd.data);
  return json(reply, { status: 'error' in reply ? (reply.error === 'denied' ? 403 : 409) : 200 });
};
