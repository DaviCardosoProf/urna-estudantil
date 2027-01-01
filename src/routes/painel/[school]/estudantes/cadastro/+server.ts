import { error, json, isHttpError } from '@sveltejs/kit';
import { asUser } from '../../../../../lib/server/db';
import { identifier } from '../../../../../lib/server/validation';
import { changeRoster } from '../../../../../lib/server/roster';
import type { RequestHandler } from './$types';
export const POST: RequestHandler = async (e) => {
  if (!e.locals.user) error(401);
  if (e.request.headers.get('origin') !== e.url.origin) error(403);
  if (e.request.headers.get('content-type')?.split(';')[0] !== 'application/json') error(415);
  const school = identifier(e.params.school);
  const body = await e.request.json().catch(() => null);
  try {
    return json(await asUser(e.locals.user, (q) => changeRoster(q, school, body)));
  } catch (ex) {
    if (isHttpError(ex)) return json({ message: ex.body.message }, { status: ex.status });
    if ((ex as { code?: string })?.code === '23505')
      return json({ message: 'Matrícula repetida. Confira a lista.' }, { status: 409 });
    throw ex;
  }
};
