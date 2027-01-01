import { createServer } from 'node:http';
import { once } from 'node:events';
import { expect, test } from '@playwright/test';

test('bloqueia a votação durante a instalação e separa Preview de produção', async ({ request }) => {
  const server = createServer();
  const previous = { ...process.env };
  const originalFetch = globalThis.fetch;
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Porta de teste indisponível');
    const origin = 'http://127.0.0.1:' + address.port;
    const authURL = 'https://abcdefghijklmnopqrst.supabase.co';
    Object.assign(process.env, {
      ORIGIN: origin,
      VERCEL: '1',
      VERCEL_ENV: 'preview',
      URNA_STAGE: 'homologacao',
      URNA_LOCAL: '',
      URNA_MEMORY: '',
      URNA_SUPABASE_URL: authURL,
      URNA_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo',
      URNA_DATABASE_URL: '',
    });
    const confirmations: string[] = [];
    globalThis.fetch = async (url) => {
      const api = new URL(url instanceof Request ? url.url : String(url));
      if (api.origin === authURL && api.pathname === '/auth/v1/signup') {
        confirmations.push(api.searchParams.get('redirect_to') ?? '');
        return Response.json({
          id: 'adccc29c-57a2-4b11-9378-6c3ce87b7031',
          email: 'teste@example.test',
        });
      }
      if (String(url) !== authURL + '/auth/v1/settings') throw Error('Teste sem rede externa');
      return Response.json({
        external: { email: true },
        mailer_autoconfirm: false,
        disable_signup: false,
      });
    };
    const { handler } = await import(new URL('../build/handler.js', import.meta.url).href);
    server.on('request', handler);
    const home = await request.get(origin);
    expect(home.status()).toBe(200);
    expect(home.headers()['x-robots-tag']).toContain('noindex');
    expect(home.headers()['cache-control']).toContain('no-store');
    const html = await home.text();
    expect(html).toContain('Ambiente em preparação');
    expect(html).toContain('Homologação');
    expect(html).not.toMatch(/Simular votação|sb_publishable_demo|URNA_DATABASE_URL/);
    const status = await request.get(origin + '/homologacao/status');
    expect(status.status()).toBe(503);
    expect(await status.json()).toEqual({ auth: true, banco: false });
    for (const path of ['/painel', '/urna', '/urna/teste'])
      expect((await request.get(origin + path)).status()).toBe(503);
    // A proteção de origem do SvelteKit é executada antes do bloqueio de instalação.
    expect((await request.post(origin + '/urna/voto')).status()).toBe(403);
    for (const path of ['/', '/urna/voto', '/urna/estado']) {
      const response = await request.post(origin + path, { headers: { origin } });
      expect(response.status(), path).toBe(503);
    }
    process.env.URNA_DATABASE_URL =
      'postgresql://urna_runtime.abcdefghijklmnopqrst:test@aws-1-sa-east-1.pooler.supabase.com:6543/postgres';
    const ready = await request.get(origin);
    const landing = await ready.text();
    expect(landing).toContain('Homologação');
    expect(landing).toContain('Sua escolha.');
    expect(landing).toContain('Entrar na urna');
    expect(landing).toContain('Administração');
    expect(landing).not.toMatch(/Simular votação|href="\/urna\/teste"/);
    expect((await request.get(origin + '/urna/teste')).status()).toBe(404);
    expect((await request.get(origin + '/painel', { maxRedirects: 0 })).status()).toBe(303);
    const invite = 'fc4e5d91-2426-49dd-9d48-3bc95329af7d';
    const signup = await request.post(origin + '/?acesso=criar&convite=' + invite, {
      headers: { origin, accept: 'text/html' },
      form: { mode: 'create', email: 'teste@example.test', password: 'teste-local-1234' },
    });
    expect(signup.status()).toBe(200);
    expect(confirmations).toEqual([origin + '/auth/confirmar']);
    const waiting = await signup.text();
    expect(waiting).toContain('Confirme seu e-mail');
    expect(waiting).toContain('autocomplete="one-time-code"');
    expect(waiting).toContain('Confirmar e entrar');
    expect(waiting).not.toContain('teste-local-1234');
    expect(new URL(signup.url()).search).toBe('?acesso=confirmar');
    expect(waiting).toContain('Voltar ao acesso');
    expect(waiting).toContain('Homologação');
    expect(waiting).not.toContain('name="password"');
    const expired = await request.get(origin + '/auth/confirmar?error=expired', { maxRedirects: 0 });
    expect(expired.status()).toBe(303);
    expect(expired.headers().location).toBe('/?confirmacao=pendente');
    const pending = await (await request.get(origin + expired.headers().location)).text();
    expect(pending).toContain('O link expirou');
    expect(pending).toContain('Entrar no painel');
    expect(pending).not.toContain('Simular votação');
    process.env.VERCEL_ENV = 'production';
    expect((await request.get(origin)).status()).toBe(503);
  } finally {
    server.close();
    server.closeAllConnections();
    globalThis.fetch = originalFetch;
    for (const key of [
      'ORIGIN',
      'VERCEL',
      'VERCEL_ENV',
      'URNA_STAGE',
      'URNA_LOCAL',
      'URNA_MEMORY',
      'URNA_SUPABASE_URL',
      'URNA_SUPABASE_PUBLISHABLE_KEY',
      'URNA_DATABASE_URL',
    ]) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
