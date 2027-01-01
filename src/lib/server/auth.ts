import { awaitConfirmation } from './confirmation';
import { checkNewPassword } from './password';
import { production } from './environment';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { error, type RequestEvent } from '@sveltejs/kit';
import { createServerClient } from '@supabase/ssr';
import { database } from './db';
import type { Identity } from '../access';
import { contact } from './validation';

const sessionName = 'urna_session';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const random = () => randomBytes(32).toString('hex');
const derive = (pass: string, salt: string) =>
  new Promise<Buffer>((ok, reject) =>
    scrypt(pass, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : ok(key),
    ),
  );

export async function resolveUser(e: RequestEvent): Promise<Identity | null> {
  const { cookies, locals } = e;
  if (process.env.URNA_DATABASE_URL) {
    const url = process.env.URNA_SUPABASE_URL,
      key = process.env.URNA_SUPABASE_PUBLISHABLE_KEY;
    if (!key || !url) error(503, 'A autenticação ainda não foi configurada.');
    locals.supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => cookies.getAll(),
        setAll: (items) => {
          for (const { name, value, options } of items)
            cookies.set(name, value, {
              ...options,
              path: '/',
              httpOnly: true,
              sameSite: 'lax',
              secure: e.url.protocol === 'https:',
            });
        },
      },
    });
    const {
      data: { user },
    } = await locals.supabase.auth.getUser();
    return user?.email && user.email_confirmed_at
      ? { id: user.id, email: user.email.toLowerCase() }
      : null;
  }
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(e.url.hostname) ||
    (!import.meta.env.DEV && process.env.URNA_LOCAL !== '1')
  )
    error(503, 'A configuração local aceita apenas este computador.');
  const token = cookies.get(sessionName);
  if (!token) return null;
  const db = await database();
  return db.transaction(
    async (q) =>
      (
        await q<Identity>(
          'select id,email from local_auth.users join local_auth.sessions on id=user_id where digest=$1 and expires_at>now()',
          [hash(token)],
        )
      )[0] ?? null,
  );
}
export async function authenticate(event: RequestEvent, form: FormData, create: boolean) {
  const email = contact(form.get('email')),
    password = String(form.get('password') ?? '');
  const minimum = create && event.locals.supabase ? 12 : 8;
  if (password.length < minimum || password.length > 128)
    error(400, `A senha precisa ter de ${minimum} a 128 caracteres.`);
  const auth = event.locals.supabase?.auth;
  if (auth) {
    if (create && production()) await checkNewPassword(password);
    const result = create
      ? await auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: new URL('/auth/confirmar', event.url.origin).href,
          },
        })
      : await auth.signInWithPassword({ email, password });
    if (result.error?.code === 'over_email_send_rate_limit')
      error(429, 'O limite de envio foi atingido. Confira a caixa de entrada ou tente mais tarde.');
    if (result.error?.code === 'email_address_not_authorized')
      error(400, 'O serviço de e-mail não autorizou o envio para esse endereço.');
    if (result.error?.code === 'email_not_confirmed') awaitConfirmation(event, email);
    if (result.error)
      error(
        400,
        create
          ? 'Não foi possível criar a conta. Confira os dados.'
          : 'Confira seu e-mail e sua senha.',
      );
    return !!result.data.session;
  }
  const db = await database();
  let user = await db.transaction(
    async (q) =>
      (
        await q<Identity & { secret: string }>('select * from local_auth.users where email=$1', [email])
      )[0],
  );
  const salt = create || !user ? random() : user.secret.split('.')[0];
  const key = await derive(password, salt);
  if (create) {
    const secret = salt + '.' + key.toString('hex');
    user = await db.transaction(
      async (q) =>
        (
          await q<Identity & { secret: string }>(
            'insert into local_auth.users(email,secret) values($1,$2) on conflict do nothing returning *',
            [email, secret],
          )
        )[0],
    );
    if (!user) error(409, 'Já existe uma conta para este e-mail. Entre com sua senha.');
  } else if (!user || !timingSafeEqual(Buffer.from(user.secret.split('.')[1], 'hex'), key))
    error(400, 'Confira seu e-mail e sua senha.');
  const token = random();
  await db.transaction(async (q) => {
    await q('delete from local_auth.sessions where expires_at<=now() or digest=$1', [
      hash(event.cookies.get(sessionName) ?? ''),
    ]);
    await q("insert into local_auth.sessions values($1,$2,now()+interval '12 hours')", [
      hash(token),
      user.id,
    ]);
  });
  event.cookies.set(sessionName, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: event.url.protocol === 'https:',
    maxAge: 43200,
  });
  return true;
}
export async function logout(e: RequestEvent) {
  if (e.locals.supabase) await e.locals.supabase.auth.signOut({ scope: 'local' });
  else {
    const db = await database();
    await db.transaction((q) =>
      q('delete from local_auth.sessions where digest=$1', [hash(e.cookies.get(sessionName) ?? '')]),
    );
    e.cookies.delete(sessionName, { path: '/' });
  }
  e.cookies.delete('school', { path: '/' });
}
