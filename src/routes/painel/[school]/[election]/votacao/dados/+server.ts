import { json, error, isHttpError } from '@sveltejs/kit';
import { createHash } from 'node:crypto';
import { asUser } from '../../../../../../lib/server/db';
import { station, stationView, operate, attendance } from '../../../../../../lib/server/polling';
import { identifier } from '../../../../../../lib/server/validation';
import type { RequestHandler } from './$types';
const handle: RequestHandler = async (e) => {
  if (!e.locals.user) error(401);
  const sid = identifier(e.params.school),
    eid = identifier(e.params.election);
  const post = e.request.method === 'POST';
  if (post && e.request.headers.get('origin') !== e.url.origin) error(403);
  if (post && e.request.headers.get('content-type')?.split(';')[0] !== 'application/json') error(415);
  const body = post ? await e.request.json().catch(() => null) : null;
  try {
    const round = e.url.searchParams.get('chamada');
    if (!post && round) {
      const rows = await asUser(e.locals.user, (q) => attendance(q, sid, eid, identifier(round)));
      const digest = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
      return json({
        digest,
        rows: digest === e.request.headers.get('x-list-version') ? undefined : rows,
      });
    }
    const info = await asUser(e.locals.user, (q) =>
      post ? operate(q, sid, eid, body) : station(q, sid, eid),
    );
    return json(stationView(info, post ? null : e.url.searchParams.get('secao')), {
      headers: { 'cache-control': 'private, no-store' },
    });
  } catch (ex) {
    if (isHttpError(ex)) return json({ message: ex.body.message }, { status: ex.status });
    if ((ex as { code?: string }).code === '42501') error(403, 'Ação não autorizada.');
    throw ex;
  }
};
export const GET = handle;
export const POST = handle;
