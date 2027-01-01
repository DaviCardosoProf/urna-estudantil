import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { database } from '../../../lib/server/db';
import { keyCookie } from '../../../lib/server/polling';
import { vote, voteCommand } from '../../../lib/server/vote';
import type { RequestHandler } from './$types';
const schema = z.strictObject({
  school: z.uuid(),
  election: z.uuid(),
  round: z.uuid(),
  command: voteCommand,
});
export const POST: RequestHandler = async (e) => {
  if (e.request.headers.get('origin') !== e.url.origin) error(403);
  if (e.request.headers.get('content-type')?.split(';')[0] !== 'application/json') error(415);
  const key = e.cookies.get(keyCookie);
  if (!key) return json({ error: 'denied' }, { status: 403 });
  const payload = schema.safeParse(await e.request.json().catch(() => null));
  if (!payload.success) return json({ error: 'invalid' }, { status: 400 });
  const { command, ...scope } = payload.data;
  const reply = await vote(await database(), scope, key, command);
  return json(reply, { status: 'error' in reply ? (reply.error === 'denied' ? 403 : 409) : 200 });
};
