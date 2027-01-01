import { expect, it, vi } from 'vitest';
import { validHosting } from './environment';
import { X509Certificate } from 'node:crypto';
import { embedded, postgresTls } from './db';
import { checkDatabase, checkAuth } from './readiness';
import { GET } from '../../routes/auth/confirmar/+server';

const project = 'abcdefghijklmnopqrst';
const config = {
  VERCEL: '1',
  VERCEL_ENV: 'preview',
  URNA_STAGE: 'homologacao',
  URNA_SUPABASE_URL: 'https://' + project + '.supabase.co',
  URNA_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  URNA_DATABASE_URL:
    'postgresql://urna_runtime.' + project + ':test@aws-1-sa-east-1.pooler.supabase.com:6543/postgres',
};
it('confia na raiz do Supabase somente no pooler e mantém a validação TLS', () => {
  const tls = postgresTls(config.URNA_DATABASE_URL);
  if (typeof tls === 'string') throw Error('O pooler precisa do certificado oficial.');
  const root = new X509Certificate(tls.ca);
  expect(root.ca).toBe(true);
  expect(root.subject).toContain('CN=Supabase Root 2021 CA');
  expect(Date.parse(root.validTo)).toBeGreaterThan(Date.now());
  expect(tls.rejectUnauthorized).toBe(true);
  expect(postgresTls(config.URNA_DATABASE_URL.replace('.com:', '.com.example:'))).toBe('verify-full');
});
it('isola a homologação de produção e do banco de ensaio', () => {
  expect(validHosting({})).toBe(true);
  expect(validHosting(config)).toBe(true);
  for (const change of [
    { VERCEL_ENV: 'production' },
    { URNA_STAGE: '' },
    { URNA_LOCAL: '1' },
    { URNA_MEMORY: '1' },
    { URNA_SUPABASE_URL: 'https://xxxxxxxxxxxxxxxxxxxx.supabase.co' },
    { URNA_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_test' },
    ...[
      '',
      config.URNA_DATABASE_URL.replace('urna_runtime', 'postgres'),
      config.URNA_DATABASE_URL + '?sslmode=disable',
      config.URNA_DATABASE_URL.replace(':6543', ':5432'),
      config.URNA_DATABASE_URL.replace('.com:', '.com.example:'),
    ].map((URNA_DATABASE_URL) => ({ URNA_DATABASE_URL })),
  ])
    expect(validHosting({ ...config, ...change })).toBe(false);
});
it('verifica os papéis da aplicação e rejeita acesso direto às cédulas', async () => {
  const db = await embedded();
  try {
    await db.transaction(async (q) => {
      await q('create role urna_runtime login noinherit');
      await q('grant urna_access,urna_kiosk to urna_runtime');
      await q('set role urna_runtime');
    });
    expect(await checkDatabase(db)).toBe(true);
    await db.transaction(async (q) => {
      await q('reset role');
      await q('grant select on urna.ballots to urna_kiosk');
      await q('set role urna_runtime');
    });
    expect(await checkDatabase(db)).toBe(false);
  } finally {
    await db.close();
  }
});
it('confere se o serviço exige a confirmação por e-mail sem criar contas', async () => {
  try {
    for (const confirm of [true, false]) {
      vi.stubGlobal('fetch', async () =>
        Response.json({
          external: { email: true },
          mailer_autoconfirm: confirm,
          disable_signup: false,
        }),
      );
      expect(await checkAuth(config.URNA_SUPABASE_URL, 'test')).toBe(!confirm);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
it('confirma o cadastro com PKCE e só redireciona para um destino interno', async () => {
  const invite = '7a83bfa0-8988-4406-a157-22fed6ac45de';
  const exchangeCodeForSession = vi
    .fn()
    .mockResolvedValue({ data: { session: { user: { email_confirmed_at: 'ok' } } } });
  const enter = async (code: string, cookie: string) =>
    GET({
      url: new URL(
        'https://example.test/auth/confirmar?next=https://out.example&sb_flow_id=demo&code=' + code,
      ),
      cookies: { get: () => cookie, delete: vi.fn() },
      locals: { supabase: { auth: { exchangeCodeForSession } } },
    } as unknown as Parameters<typeof GET>[0]);
  await expect(enter('ok', invite)).rejects.toMatchObject({
    status: 303,
    location: '/painel',
  });
  expect(exchangeCodeForSession).toHaveBeenCalledWith('ok', { flowId: 'demo' });
  await expect(enter('ok', '//out.example')).rejects.toMatchObject({ location: '/painel' });
  exchangeCodeForSession.mockResolvedValueOnce({ error: {}, data: { session: null } });
  await expect(enter('expired', invite)).rejects.toMatchObject({
    location: '/?confirmacao=pendente',
  });
  await expect(enter('', '')).rejects.toMatchObject({ location: '/?confirmacao=pendente' });
  expect(exchangeCodeForSession).toHaveBeenCalledTimes(3);
});

it('só abre produção no projeto oficial, sem compartilhar a base com prévias', () => {
  const ref = 'qdjvmklybhxfpelpvmkz';
  const real = {
    ...config,
    VERCEL_ENV: 'production',
    URNA_STAGE: 'producao',
    VERCEL_PROJECT_ID: 'prj_MXc5VEWYotwopabj127sMkaPP3gv',
    URNA_SUPABASE_URL: config.URNA_SUPABASE_URL.replace(project, ref),
    URNA_DATABASE_URL: config.URNA_DATABASE_URL.replace(project, ref),
  };
  expect(validHosting(real)).toBe(true);
  for (const change of [
    { VERCEL_ENV: 'preview' },
    { VERCEL_TARGET_ENV: 'development' },
    { VERCEL_PROJECT_ID: 'outra' },
    { URNA_LOCAL: '1' },
    { URNA_MEMORY: '1' },
    { URNA_STAGE: 'homologacao', VERCEL_ENV: 'preview' },
    { URNA_SUPABASE_URL: config.URNA_SUPABASE_URL, URNA_DATABASE_URL: config.URNA_DATABASE_URL },
    { VERCEL: '', VERCEL_ENV: '', URNA_STAGE: '' },
    { URNA_STAGE: 'prod' },
  ]) {
    expect(validHosting({ ...real, ...change })).toBe(false);
  }
});
