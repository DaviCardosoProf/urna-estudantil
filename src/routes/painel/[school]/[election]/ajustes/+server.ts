import { error, json, isHttpError } from '@sveltejs/kit';
import { asUser } from '../../../../../lib/server/db';
import { identifier } from '../../../../../lib/server/validation';
import { preparation, changePreparation } from '../../../../../lib/server/preparation';
import type { RequestHandler } from './$types';
const handle: RequestHandler = async (e) => {
  const me = e.locals.user;
  if (!me) error(401);
  const post = e.request.method === 'POST';
  if (post && e.request.headers.get('origin') !== e.url.origin) error(403);
  if (post && e.request.headers.get('content-type')?.split(';')[0] !== 'application/json') error(415);
  const sid = identifier(e.params.school),
    eid = identifier(e.params.election);
  const body = post ? await e.request.json().catch(() => null) : null;
  try {
    const result = await asUser(me, (q) =>
      post ? changePreparation(q, sid, eid, body) : preparation(q, sid, eid),
    );
    // A lista só trafega novamente se mudou no cadastro geral.
    return json({
      ...result,
      students:
        e.request.headers.get('x-roster-version') === result.rosterVersion
          ? undefined
          : result.students,
    });
  } catch (ex) {
    if (isHttpError(ex)) return json({ message: ex.body.message }, { status: ex.status });
    if ((ex as { code?: string })?.code === '23505')
      return json({ message: 'Já existe um cadastro com esses dados nesta eleição.' }, { status: 400 });
    throw ex;
  }
};
export const GET = handle;
export const POST = handle;
