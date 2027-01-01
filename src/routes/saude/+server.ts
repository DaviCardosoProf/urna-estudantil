import { error } from '@sveltejs/kit';
import { database } from '../../lib/server/db';
import { checkAuth, checkDatabase } from '../../lib/server/readiness';
import { production } from '../../lib/server/environment';
import type { RequestHandler } from './$types';

// Sem detalhes internos ou credenciais. Agrupa sondagens da mesma instância.
let health: Promise<boolean> | undefined;
let until = 0;
export const GET: RequestHandler = async () => {
  if (!production()) error(404);
  if (!health || Date.now() >= until) {
    until = Date.now() + 30000;
    health = Promise.all([
      checkAuth(process.env.URNA_SUPABASE_URL!, process.env.URNA_SUPABASE_PUBLISHABLE_KEY!),
      database().then(checkDatabase),
    ])
      .then((checks) => checks.every(Boolean))
      .catch(() => false);
  }
  return new Response(null, { status: (await health) ? 204 : 503 });
};
