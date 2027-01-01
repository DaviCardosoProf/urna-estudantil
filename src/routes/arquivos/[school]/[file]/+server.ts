import { error } from '@sveltejs/kit';
import { asUser } from '../../../../lib/server/db';
import { identifier } from '../../../../lib/server/validation';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = async ({ params, locals }) => {
  if (!locals.user) error(401);
  const [file] = await asUser(locals.user, (q) =>
    q<{ body: Uint8Array }>('select body from files where school_id=$1 and id=$2', [
      identifier(params.school),
      identifier(params.file),
    ]),
  );
  if (!file) error(404);
  return new Response(new Uint8Array(file.body), {
    headers: {
      'content-type': 'application/octet-stream',
      'content-disposition': 'attachment; filename="arquivo.bin"',
    },
  });
};
