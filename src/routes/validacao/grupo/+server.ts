import { error, json } from '@sveltejs/kit';
import { database } from '../../../lib/server/db';
import { groupRequest, testGroup } from '../../../lib/server/testGroup';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, url }) => {
  if (request.headers.get('origin') !== url.origin) error(403);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') error(415);
  if (Number(request.headers.get('content-length')) > 512) error(413);
  const payload = groupRequest.safeParse(await request.json().catch(() => null));
  if (!payload.success) return json({ error: 'invalid' }, { status: 400 });
  try {
    const result = await testGroup(await database(), payload.data);
    return json(result, { status: 'error' in result ? (result.error === 'closed' ? 404 : 409) : 200 });
  } catch {
    return json({ error: 'unavailable' }, { status: 503 });
  }
};
