import { error, json } from '@sveltejs/kit';
import { database } from '../../../lib/server/db';
import { homologation } from '../../../lib/server/environment';
import { checkAuth, checkDatabase } from '../../../lib/server/readiness';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => {
  if (!homologation()) error(404);
  const [auth, banco] = await Promise.all([
    checkAuth(process.env.URNA_SUPABASE_URL!, process.env.URNA_SUPABASE_PUBLISHABLE_KEY!).catch(
      () => false,
    ),
    locals.preparing
      ? false
      : database()
          .then(checkDatabase)
          .catch(() => false),
  ]);
  return json({ auth, banco }, { status: auth && banco ? 200 : 503 });
};
