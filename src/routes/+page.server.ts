import {
  pendingEmail,
  awaitConfirmation,
  forgetConfirmation,
  confirmEmail,
} from '../lib/server/confirmation';
import { checkAuth } from '../lib/server/readiness';
import { redirect } from '@sveltejs/kit';
import { authenticate } from '../lib/server/auth';
import { friendly } from '../lib/server/portal';
import type { Actions, PageServerLoad } from './$types';
export const load: PageServerLoad = async (e) => {
  const { url, locals } = e;
  if (locals.preparing) {
    const auth = await checkAuth(
      process.env.URNA_SUPABASE_URL!,
      process.env.URNA_SUPABASE_PUBLISHABLE_KEY!,
    ).catch(() => false);
    return { preparing: true, auth, local: false, signedIn: false };
  }
  return {
    confirmationEmail: url.searchParams.get('acesso') === 'confirmar' ? pendingEmail(e) : '',
    pending: !!locals.supabase && url.searchParams.get('confirmacao') === 'pendente',
    local: !locals.supabase,
    signedIn: !!locals.user,
  };
};
export const actions: Actions = {
  default: async (e) =>
    friendly(async () => {
      const form = await e.request.formData();
      const mode = form.get('mode');
      if (mode === 'verify' || mode === 'resend') return confirmEmail(e, form, mode === 'resend');
      const ready = await authenticate(e, form, mode === 'create');
      if (!ready) awaitConfirmation(e, String(form.get('email')));
      forgetConfirmation(e);
      redirect(303, '/painel');
    }),
};
