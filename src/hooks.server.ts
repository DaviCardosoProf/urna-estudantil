import type { Handle } from '@sveltejs/kit/hooks';
import { resolveUser } from './lib/server/auth';
import { homologation, previewProject, validHosting } from './lib/server/environment';
export const handle: Handle = async ({ event, resolve }) => {
  const configured = validHosting();
  event.locals.preparing =
    !configured &&
    !!previewProject() &&
    !process.env.URNA_DATABASE_URL &&
    event.request.method === 'GET' &&
    ['/', '/homologacao/status'].includes(event.url.pathname);
  if (!configured && !event.locals.preparing) {
    return new Response('A Urna está temporariamente indisponível. Tente novamente em instantes.', {
      status: 503,
      headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' },
    });
  }
  // A urna não carrega a sessão do administrador nem consulta a base de cadastros.
  event.locals.user =
    event.locals.preparing ||
    event.url.pathname === '/homologacao/status' ||
    event.url.pathname === '/saude' ||
    event.url.pathname === '/validacao' ||
    event.url.pathname.startsWith('/validacao/') ||
    event.url.pathname.startsWith('/urna/') ||
    event.url.pathname === '/urna'
      ? null
      : await resolveUser(event);
  const response = await resolve(event);
  response.headers.set('cache-control', 'private, no-store');
  if (homologation() || event.url.pathname !== '/')
    response.headers.set('x-robots-tag', 'noindex, nofollow');
  // O envio nativo de formulários precisa preservar a origem local para a proteção CSRF.
  response.headers.set(
    'referrer-policy',
    event.url.pathname.startsWith('/auth/') ? 'no-referrer' : 'same-origin',
  );
  response.headers.set('permissions-policy', 'camera=(self), microphone=(), geolocation=()');
  response.headers.set('x-content-type-options', 'nosniff');
  response.headers.set('x-frame-options', 'DENY');
  return response;
};
