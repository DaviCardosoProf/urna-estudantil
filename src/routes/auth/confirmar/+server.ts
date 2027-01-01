import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// O destino é interno e independe de parâmetros de redirecionamento externos.
export const GET: RequestHandler = async ({ url, locals }) => {
  if (!locals.supabase) error(404);
  const code = url.searchParams.get('code');
  const flowId = url.searchParams.get('sb_flow_id');
  const token = /^[a-zA-Z0-9_-]{1,256}$/;
  if (code && token.test(code) && (!flowId || token.test(flowId))) {
    const result = await locals.supabase.auth.exchangeCodeForSession(
      code,
      flowId ? { flowId } : undefined,
    );
    if (!result.error && result.data.session?.user.email_confirmed_at) {
      redirect(303, '/painel');
    }
  }
  redirect(303, '/?confirmacao=pendente');
};
