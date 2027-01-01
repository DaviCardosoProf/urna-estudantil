import { error, json } from '@sveltejs/kit';
import { markAttendance } from '../../../../../lib/server/polling';
import { asUser } from '../../../../../lib/server/db';
import { identifier } from '../../../../../lib/server/validation';
import type { RequestHandler } from './$types';
export const POST: RequestHandler = async ({ request, params, locals, url }) => {
  if (!locals.user) error(401);
  if (request.headers.get('origin') !== url.origin) error(403);
  const form = await request.formData();
  const present = form.get('present');
  if (present !== 'true' && present !== 'false') error(400);
  const round = form.get('round');
  const rev = form.get('revision');
  return json(
    await asUser(locals.user, (q) =>
      markAttendance(
        q,
        identifier(params.school),
        identifier(params.election),
        identifier(form.get('id')),
        present === 'true',
        rev ? Number(rev) : null,
        round ? identifier(round) : null,
      ),
    ),
  );
};
