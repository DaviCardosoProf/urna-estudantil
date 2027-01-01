import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { contact } from './validation';

const cookie = '__Host-urna-confirmacao';
export function pendingEmail(event: RequestEvent) {
  if (!event.locals.supabase || event.locals.user) return '';
  const email = event.cookies.get(cookie);
  if (!email) return '';
  try {
    return contact(email);
  } catch {
    return '';
  }
}
export function forgetConfirmation(event: RequestEvent) {
  if (event.cookies.get(cookie)) event.cookies.delete(cookie, { path: '/', secure: true });
}
export function awaitConfirmation(event: RequestEvent, email: string): never {
  event.cookies.set(cookie, contact(email), {
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: 3600,
  });
  redirect(303, '/?acesso=confirmar');
}
export async function confirmEmail(event: RequestEvent, form: FormData, resend: boolean) {
  const auth = event.locals.supabase?.auth;
  if (!auth) error(404);
  if (event.locals.user) redirect(303, '/painel');
  const email = contact(form.get('email'));
  if (resend) {
    if (email !== pendingEmail(event))
      error(400, 'Volte ao acesso e entre com o e-mail do cadastro para pedir outro código.');
    const { error: issue } = await auth.resend({ type: 'signup', email });
    if (issue)
      error(
        issue.status === 429 ? 429 : 400,
        issue.status === 429
          ? 'Aguarde um pouco antes de pedir outro código.'
          : 'Não foi possível reenviar o código. Tente novamente mais tarde.',
      );
    return { resent: true };
  }
  const raw = form.get('token');
  const token = typeof raw === 'string' ? raw.trim().replace(/[\s-]/g, '') : '';
  if (!/^\d{6,10}$/.test(token)) error(400, 'Cole o código numérico recebido por e-mail.');
  const { data, error: issue } = await auth.verifyOtp({ type: 'email', email, token });
  if (issue?.status === 429) error(429, 'Aguarde um pouco antes de tentar novamente.');
  if (issue && (issue.status ?? 0) >= 500)
    error(503, 'A confirmação está indisponível. Tente novamente em instantes.');
  if (
    issue ||
    !data.session?.user.email_confirmed_at ||
    data.session.user.email?.toLowerCase() !== email
  )
    error(400, 'Código inválido ou expirado. Confira o e-mail e use o código mais recente.');
  forgetConfirmation(event);
  redirect(303, '/painel');
}
