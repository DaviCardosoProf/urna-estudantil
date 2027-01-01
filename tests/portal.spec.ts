import { createServer } from 'node:http';
import { once } from 'node:events';
import { expect, test, request, type APIRequestContext } from '@playwright/test';
import type { Database } from '../src/lib/server/db';

// O servidor compilado roda no processo do teste. Só o teste prepara a chamada e os arquivos.
// Não há rota de simulação nem credencial privilegiada exposta ao cliente.
const server = createServer();
let origin: string;
const sessions: APIRequestContext[] = [];
const store = globalThis as typeof globalThis & {
  urnaDb?: Promise<Database>;
  urnaDemo?: Promise<{ db: Database }>;
};
test.beforeAll(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Porta local indisponível');
  origin = 'http://127.0.0.1:' + address.port;
  Object.assign(process.env, {
    ORIGIN: origin,
    URNA_LOCAL: '1',
    URNA_MEMORY: '1',
    URNA_DATABASE_URL: '',
    URNA_SUPABASE_URL: '',
    URNA_SUPABASE_PUBLISHABLE_KEY: '',
  });
  const handlerUrl = new URL('../build/handler.js', import.meta.url);
  const { handler } = await import(handlerUrl.href);
  server.on('request', handler);
});
test.afterAll(async () => {
  for (const session of sessions) await session.dispose();
  server.close();
  if (store.urnaDb) await (await store.urnaDb).close();
  const demo = store.urnaDemo;
  if (demo) await (await demo).db.close();
});
async function connect() {
  const session = await request.newContext({
    baseURL: origin,
    extraHTTPHeaders: { origin, accept: 'text/html' },
  });
  sessions.push(session);
  return session;
}
async function submit(
  session: APIRequestContext,
  path: string,
  fields: Record<string, string>,
  status: number,
) {
  const body = new URLSearchParams(fields);
  const res = await session.post(path, {
    maxRedirects: 0,
    data: body.toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  });
  expect(res.status(), (await res.text()).slice(0, 180)).toBe(status);
  return res;
}
const panel = (session: APIRequestContext) => session.get('/painel').then((r) => r.text());
const update = '/painel?/update';
const password = 'senha-apenas-para-teste';
async function register(email: string) {
  const session = await connect();
  await submit(session, '/', { email, password, mode: 'create' }, 303);
  return session;
}
async function createSchool(session: APIRequestContext, name: string) {
  await submit(session, update, { action: 'school', name }, 200);
  const cookie = (await session.storageState()).cookies.find((c) => c.name === 'school');
  expect(cookie).toBeDefined();
  return cookie!.value;
}
async function db() {
  if (!store.urnaDb) throw new Error('Banco local não iniciado');
  return await store.urnaDb;
}
test('instalação sem cadastros, autenticação, sessão e urna bloqueada', async () => {
  const session = await connect();
  const home = await (await session.get('/')).text();
  expect(home).toContain('Simular votação');
  expect(home).toContain('href="/urna"');
  expect(home).toContain('href="/?acesso=entrar"');
  expect(home).not.toContain('name="password"');
  const login = await (await session.get('/?acesso=entrar')).text();
  expect(login).toContain('Entrar no painel');
  expect(login).toContain('autocomplete="current-password"');
  expect(login).toContain('href="/?acesso=criar"');
  const signup = await (await session.get('/?acesso=criar')).text();
  expect(signup).toContain('Crie sua conta');
  expect(signup).toContain('autocomplete="new-password"');
  expect((await session.get('/painel', { maxRedirects: 0 })).status()).toBe(303);
  expect(await (await session.get('/urna')).text()).toContain('Urna sem vínculo');
  const email = 'teste@example.test';
  await submit(session, '/?acesso=criar', { email, password, mode: 'create' }, 303);
  const active = await (await session.get('/')).text();
  expect(active).toContain('href="/painel"');
  expect(active).toContain('Abrir painel');
  expect(await panel(session)).toContain('Criar escola');
  await submit(session, '/painel?/logout', {}, 303);
  expect((await session.get('/painel', { maxRedirects: 0 })).status()).toBe(303);
  await submit(session, '/?acesso=entrar', { email, password: 'outra-senha', mode: 'login' }, 400);
  await submit(session, '/?acesso=entrar', { email, password, mode: 'login' }, 303);
  expect(await panel(session)).toContain('Criar escola');
});

test('cada administrador acessa apenas suas escolas, presenças e arquivos', async () => {
  const email = 'alfa@example.test',
    a = await register(email),
    b = await register('direcao@example.test');
  const alfa = await createSchool(a, 'Escola Alfa'),
    beta = await createSchool(b, 'Escola Beta');
  await submit(b, update, { action: 'draft', title: 'Grêmio Beta', school: beta }, 200);
  await submit(a, update, { action: 'switch', school: beta }, 403);
  const { election, id, file, privateFile } = await (
    await db()
  ).transaction(async (q) => {
    const [{ election }] = await q<{ election: string }>(
      "update urna.elections set phase='open' where school_id=$1 returning id as election",
      [beta],
    );
    const [{ id }] = await q<{ id: string }>(
      "insert into urna.attendance(school_id,election_id,name) values ($1,$2,'Nome fictício') returning id",
      [beta, election],
    );
    const [list, score] = await q<{ id: string }>(
      "insert into urna.files(school_id,election_id,required,body) values ($1,$2,'checkin','lista'),($1,$2,'partial','placar') returning id",
      [beta, election],
    );
    return {
      election,
      id,
      file: '/arquivos/' + beta + '/' + list.id,
      privateFile: '/arquivos/' + beta + '/' + score.id,
    };
  });
  expect((await a.get(file)).status()).toBe(404);
  expect(await panel(a)).not.toContain('Escola Beta');
  const roll = '/painel?secao=participacao&eleicao=' + election;
  expect(await panel(b)).not.toContain('Nome fictício');
  expect(await (await b.get(roll)).text()).toContain('Marcar presença');
  expect((await a.get(roll)).status()).toBe(403);
  expect(await panel(a)).not.toContain('Nome fictício');
  expect(await panel(a)).toContain('Escola Alfa');
  await submit(a, update, { action: 'rename', name: 'Inválido', school: beta }, 403);
  await submit(a, update, { action: 'draft', title: 'Inválido', school: beta }, 403);
  const path = '/painel/' + beta + '/' + election + '/presencas';
  await submit(a, path, { id, present: 'true' }, 403);
  await submit(b, path, { id, present: 'true' }, 200);
  expect(await (await b.get(roll)).text()).toContain('Desfazer presença');
  expect(await (await b.get(file)).text()).toBe('lista');
  expect(await (await b.get(privateFile)).text()).toBe('placar');
  expect((await a.get(privateFile)).status()).toBe(404);
  expect((await a.get('/painel/' + beta + '/estudantes')).status()).toBe(403);
  expect((await b.get('/painel/' + alfa + '/estudantes')).status()).toBe(403);
});
test('uma conta cria e alterna escolas independentes, inclusive após sair e voltar', async () => {
  const email = 'escolas@example.test';
  const admin = await register(email);
  const first = await createSchool(admin, 'Escola Um');
  await submit(admin, update, { action: 'draft', title: 'Eleição da primeira', school: first }, 200);
  const second = await createSchool(admin, 'Escola Dois');
  expect(await panel(admin)).not.toContain('Eleição da primeira');
  await submit(admin, update, { action: 'switch', school: first }, 200);
  expect(await panel(admin)).toContain('Eleição da primeira');
  await submit(admin, '/painel?/logout', {}, 303);
  await submit(admin, '/', { email, password, mode: 'login' }, 303);
  await submit(admin, update, { action: 'switch', school: second }, 200);
  expect(await panel(admin)).toContain('Escola Dois');
  expect(await panel(admin)).not.toContain('Eleição da primeira');
});
test('atalhos de convites e comandos de delegação ficam indisponíveis', async () => {
  const admin = await register('unico@example.test');
  const school = await createSchool(admin, 'Escola Particular');
  const html = await panel(admin);
  expect(html).toContain('Configurações');
  expect(await (await admin.get('/painel?secao=configuracoes')).text()).toContain('Nome da escola');
  expect(html).not.toMatch(/Meu acesso|Equipe|Convidar|Convite|Permissões/);
  const code = 'fc4e5d91-2426-49dd-9d48-3bc95329af7d';
  expect((await admin.get('/convite/' + code)).status()).toBe(404);
  const next = await connect();
  const login = await submit(
    next,
    '/?convite=' + code,
    { email: 'outra@example.test', password, mode: 'create' },
    303,
  );
  expect(login.headers().location).toBe('/painel');
  for (const action of ['invite', 'edit', 'cancel', 'accept', 'remove']) {
    await submit(
      admin,
      update,
      { action, school, invite: code, profile: 'admin', email: 'outra@example.test' },
      400,
    );
  }
  expect(await panel(next)).not.toContain('Escola Particular');
});

test('urna local anônima, perda de resposta e chamada independente da cédula', async () => {
  const browser = await connect();
  const path = '/urna/teste';
  const endpoint = (slug: string) => path + '/' + slug + '/voto';
  const post = async (slug: string, data: object, status = 200) => {
    const result = await browser.post(endpoint(slug), {
      data,
      headers: { accept: 'application/json' },
    });
    expect(result.status()).toBe(status);
    return await result.json();
  };
  const stats = async () => {
    const demo = await store.urnaDemo!;
    return demo.db.transaction((q) =>
      q(`select s.name,r.received,
   (select count(*)::int from urna.ballots where round_id=r.id) ballots,
   (select count(*)::int from urna.attendance where election_id=r.election_id and present) marked
   from urna.schools s join urna.voting_rounds r on r.school_id=s.id order by s.name`),
    );
  };
  const response = await browser.get(path);
  expect(response.headers()['referrer-policy']).toBe('same-origin');
  const menu = await response.text();
  expect(
    (
      await browser.post(path, {
        headers: { origin: 'https://example.test' },
        form: { action: 'enter', school: 'sol' },
      })
    ).status(),
  ).toBe(403);
  expect(menu).toContain('Escola Horizonte');
  expect(menu).toContain('Escola Mar Azul');
  await post('sol', { action: 'start' }, 403);
  await submit(browser, path, { action: 'enter', school: 'sol', loss: 'on' }, 303);
  await submit(browser, path, { action: 'enter', school: 'mar' }, 303);
  const kiosk = await (await browser.get(path + '/sol')).text();
  expect(kiosk).toContain('Escola Horizonte');
  expect(kiosk).not.toContain('Estudante 001');
  expect(kiosk).not.toContain('Escola Mar Azul');
  await post('sol', { action: 'start', name: 'Estudante 001' }, 400);
  const [a, b] = await Promise.all(['sol', 'mar'].map((s) => post(s, { action: 'start' })));
  expect(a.choices[0].label).toBe('Voz Ativa');
  expect(b.choices[0].label).toBe('Onda Jovem');
  await post('mar', { action: 'status', session: a.session }, 403);
  await post('sol', { action: 'cast', session: a.session, choice: b.choices[0].id }, 409);
  const command = { action: 'cast', session: a.session, choice: a.choices[0].id };
  const lost = await browser.post(endpoint('sol'), { data: command });
  await lost.dispose();
  expect(await post('sol', { action: 'status', session: a.session })).toEqual({ recorded: true });
  expect(await post('sol', command)).toEqual({ recorded: true });
  expect(await stats()).toEqual([
    { name: 'Escola Horizonte', received: 1, ballots: 1, marked: 0 },
    { name: 'Escola Mar Azul', received: 0, ballots: 0, marked: 0 },
  ]);
  await submit(
    browser,
    path,
    { action: 'mark', school: 'sol', id: 'Estudante 001', present: 'true' },
    200,
  );
  expect((await stats())[0]).toMatchObject({ received: 1, ballots: 1, marked: 1 });
  await submit(browser, path, { action: 'pause', school: 'mar' }, 200);
  await submit(browser, path, { action: 'resume', school: 'mar' }, 200);
  expect(
    await post('mar', { action: 'cast', session: b.session, choice: b.choices[0].id }, 409),
  ).toEqual({ error: 'expired' });
  expect((await stats())[1]).toMatchObject({ received: 0, ballots: 0, marked: 0 });
  expect(await (await db()).transaction((q) => q('select * from urna.voting_rounds'))).toEqual([]);
});

test('somente o dono da escola importa e consulta o cadastro', async () => {
  const owner = await register('cadastro@example.test');
  const school = await createSchool(owner, 'Escola da Lista');
  const path = '/painel/' + school + '/estudantes';
  const outsider = await register('outro-lista@example.test');
  expect((await outsider.get(path)).status()).toBe(403);
  const html = await (await owner.get(path)).text();
  expect(html).toContain('Importar estudantes');
  const version = html.match(/[a-f0-9]{64}/)?.[0];
  expect(version).toBeTruthy();
  const action = {
    type: 'import',
    mode: 'partial',
    deactivate: 0,
    format: {
      signature: 'ef'.repeat(32),
      columns: { name: 2, classroom: 1, registration: 0, call_no: -1, digit: -1, status: -1 },
    },
    rows: [
      { name: 'Exemplo Fictício', registration: '0002A', classroom: '8º A', call_no: '01', line: 2 },
    ],
  };
  const post = (actor: APIRequestContext) =>
    actor.post(path + '/cadastro', { data: { action, version } });
  expect((await post(outsider)).status()).toBe(403);
  const ok = await post(owner);
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toMatchObject({
    students: [{ registration: '0002A', active: true }],
    formats: [action.format],
  });
  expect(await (await owner.get(path)).text()).toContain(action.format.signature);
  expect(await (await outsider.get(path)).text()).not.toContain(action.format.signature);
  expect((await post(owner)).status()).toBe(409);
  expect(await (await owner.get(path)).text()).toContain('Exemplo Fictício');
  expect(await (await outsider.get(path)).text()).not.toContain('Exemplo Fictício');
  expect(await panel(owner)).toContain('1 estudante ativo');
});

test('Nova eleição leva ao resumo e salva as chapas só no rascunho autorizado', async () => {
  const owner = await register('rascunho@example.test');
  const school = await createSchool(owner, 'Escola Aurora');
  const create = await submit(owner, update, { action: 'draft', school }, 303);
  const path = create.headers().location;
  expect(path).toMatch(new RegExp('^/painel/' + school + '/[a-f0-9-]+$'));
  const page = await owner.get(path);
  expect(page.status()).toBe(200);
  const html = await page.text();
  expect(html).toContain('Cadastrar chapa');
  expect(html).toContain('Regras da eleição');
  for (const section of ['chapas', 'eleitores', 'urnas', 'regras']) {
    expect(html).toContain(path + '?secao=' + section);
  }
  const url = path + '/ajustes';
  const init = await (await owner.get(url)).json();
  expect(init.rules.victory).toBe('absolute');
  expect(init.students).toEqual([]);
  expect(init.station).not.toHaveProperty('clerk');
  expect(init.station.attendanceOpen).toBe(false);
  const data = {
    revision: init.revision,
    action: { type: 'slate', name: 'Voz Ativa', number: 1, approved: true },
  };
  const res = await owner.post(url, { data, headers: { 'x-roster-version': init.rosterVersion } });
  expect(res.status()).toBe(200);
  const saved = await res.json();
  expect(saved.slates).toHaveLength(1);
  expect(saved.students).toBeUndefined();
  expect(await (await owner.get(path)).text()).toContain('Importar estudantes');
  expect((await owner.post(url, { data })).status()).toBe(409);
  expect(
    (await owner.post(url, { data, headers: { origin: 'https://outra.example.test' } })).status(),
  ).toBe(403);
  const email = 'observa-rascunho@example.test';
  const guest = await register(email);
  expect(html).not.toMatch(/Convidar|Equipe|Convites/);
  expect(init).not.toHaveProperty('team');
  expect(init).not.toHaveProperty('permissions');
  expect(
    (
      await owner.post(url, {
        data: {
          revision: saved.revision,
          action: { type: 'invite', profile: 'admin', rights: ['setup'], email },
        },
      })
    ).status(),
  ).toBe(400);
  expect((await guest.get(path)).status()).toBe(403);
  expect((await guest.get(url)).status()).toBe(403);
  expect((await guest.post(url, { data })).status()).toBe(403);
  expect(await panel(guest)).not.toContain('Preparar Grêmio');
});

test('duas urnas autorizadas por código, voto separado da presença e placar restrito', async () => {
  const admin = await register('comissao-dia@example.test'),
    school = await createSchool(admin, 'Horizonte do teste');
  const create = await submit(admin, update, { action: 'draft', school }, 303);
  const path = create.headers().location,
    actions = path + '/votacao/dados';
  const roster = '/painel/' + school + '/estudantes';
  const version = (await (await admin.get(roster)).text()).match(/[a-f0-9]{64}/)![0];
  const rows = [1, 2, 3].map((i) => ({
    name: 'Fictício ' + i,
    registration: 'RA' + i,
    line: i + 1,
    call_no: '0' + i,
    classroom: '8º B',
  }));
  expect(
    (
      await admin.post(roster + '/cadastro', {
        data: { version, action: { type: 'import', rows, mode: 'partial', deactivate: 0 } },
      })
    ).status(),
  ).toBe(200);
  const prepare = await admin.post(path + '/ajustes', {
    data: {
      revision: 1,
      action: { type: 'slate', number: 31, name: 'Voz Estudantil', approved: true, avatar: 'icon:5' },
    },
  });
  const state = (await prepare.json()).station;
  const opener = { action: 'open', version: state.ready.version, revision: state.revision };
  expect((await admin.post(actions, { data: opener })).status()).toBe(409);
  const device = await connect(),
    second = await connect();
  const getDevice = async (client: APIRequestContext) => (await client.post('/urna/estado')).json();
  for (const client of [device, second]) {
    const pending = await getDevice(client);
    expect(pending.state).toBe('new');
    expect((await getDevice(client)).code).toBe(pending.code);
    expect((await client.get(actions, { maxRedirects: 0 })).status()).toBe(401);
    expect(
      (await admin.post(actions, { data: { action: 'pair', label: '', code: pending.code } })).status(),
    ).toBe(200);
    expect(await getDevice(client)).toMatchObject({ state: 'draft', election: state.id });
  }
  const opened = await admin.post(actions, { data: opener });
  expect(opened.status()).toBe(200);
  const live = await opened.json();
  expect(live.phase).toBe('open');
  expect(live.terminals).toHaveLength(2);
  expect(live.scores).toBeUndefined();
  const downloads = path + '/relatorios/';
  expect((await admin.get(downloads + 'resultado.pdf')).status()).toBe(409);
  const nominalUrl = downloads + 'presencas.csv?turno=' + live.round;
  expect(await (await admin.get(nominalUrl)).text()).toContain('Provisória');
  const kiosk = await getDevice(device);
  expect(kiosk.state).toBe('open');
  expect(kiosk).not.toHaveProperty('scores');
  expect(JSON.stringify(kiosk)).not.toContain('Fictício');
  const vote = (client: APIRequestContext, command: unknown) =>
    client.post('/urna/voto', {
      data: { school, election: kiosk.election, round: kiosk.round, command },
    });
  const { choices, session } = await (await vote(device, { action: 'start' })).json();
  expect(choices[0].label).toBe('31 · Voz Estudantil');
  const cast = { action: 'cast', session, choice: choices[0].id };
  expect((await vote(second, cast)).status()).toBe(403);
  await vote(device, cast);
  expect(await (await vote(device, { action: 'status', session })).json()).toEqual({ recorded: true });
  expect(await (await vote(device, cast)).json()).toEqual({ recorded: true });
  const after = await (await admin.get(actions)).json();
  expect(after.attendanceOpen).toBe(true);
  expect(after.scores).toBeUndefined();
  const partial = actions + '?secao=apuracao';
  expect((await (await admin.get(partial)).json()).scores[0].votes).toBe(1);
  const slateList = await (await admin.get(actions + '?secao=chapas')).json();
  expect(slateList.scores).toBeUndefined();
  expect(slateList.options).toEqual(['31 · Voz Estudantil']);
  expect(after.totals).toEqual({ eligible: 3, present: 0, received: 1 });
  const list = actions + '?chamada=' + kiosk.round;
  const client = await register('outra-escola-dia@example.test');
  await createSchool(client, 'Outra escola');
  expect((await client.get(actions)).status()).toBe(403);
  expect((await client.get(list)).status()).toBe(403);
  expect((await client.get(partial)).status()).toBe(403);
  const denied = await client.get(path + '/votacao');
  expect(denied.status()).toBe(403);
  expect(await denied.text()).not.toMatch(/Voz Estudantil|Fictício 1/);
  const [row] = (await (await admin.get(list)).json()).rows;
  const mark = { round: kiosk.round, id: row.id, revision: String(row.revision), present: 'true' };
  await submit(client, path + '/presencas', mark, 403);
  await submit(admin, path + '/presencas', mark, 200);
  expect((await (await admin.get(actions)).json()).totals.present).toBe(1);
  const paused = await (
    await admin.post(actions, { data: { action: 'pause', round: live.round, revision: live.revision } })
  ).json();
  expect((await getDevice(second)).state).toBe('paused');
  await admin.post(actions, { data: { action: 'block', device: live.terminals[0].id } });
  expect((await getDevice(device)).state).toBe('blocked');
  await admin.post(actions, {
    data: { action: 'close', round: live.round, revision: paused.revision },
  });
  expect((await getDevice(second)).state).toBe('closed');
  const review = await (await admin.get(actions)).json();
  expect(review.tally.plan.kind).toBe('winner');
  expect(review.slates[0].avatar).toBe('icon:5');
  const finish = { action: 'settle', round: live.round, selected: [], operation: 'finish', present: 1 };
  const rejected = await admin.post(actions, { data: { ...finish, winner: review.slates[0].id } });
  expect(rejected.status()).toBe(400);
  const done = await (await admin.post(actions, { data: finish })).json();
  expect(done.phase).toBe('archived');
  for (const file of [
    'resultado.pdf',
    'participacao.csv?turno=' + live.round,
    'presencas.csv?turno=' + live.round,
  ]) {
    expect((await client.get(downloads + file)).status()).toBe(403);
    expect((await device.get(downloads + file)).status()).toBe(401);
    const report = await admin.get(downloads + file);
    expect(report.status()).toBe(200);
    expect(report.headers()['cache-control']).toContain('no-store');
    expect(report.headers()['content-disposition']).toContain('attachment');
  }
  const rollView =
    '/painel?escola=' +
    school +
    '&eleicao=' +
    live.id +
    '&secao=relatorios&turno=' +
    live.round +
    '&lista=1';
  expect((await client.get(rollView)).status()).toBe(403);
  expect(await (await admin.get(rollView)).text()).toContain('Fictício 1');
  expect((await admin.get(downloads + 'presencas.csv?turno=' + school)).status()).toBe(404);
  const savedRoll = await (await admin.get(nominalUrl)).text();
  expect(savedRoll).toContain('Consolidada');
  expect(savedRoll).not.toContain('Voz Estudantil');
  await submit(admin, path + '/presencas', { ...mark, present: 'false', revision: '1' }, 403);
  expect(await (await admin.get(nominalUrl)).text()).toBe(savedRoll);
  expect(done.reports[0].winner).toBe(review.slates[0].id);
  expect((await (await admin.post(actions, { data: finish })).json()).reports).toEqual(done.reports);
  expect((await getDevice(second)).state).toBe('blocked');
  expect((await admin.get(list)).status()).toBe(403);
  expect(await (await admin.get('/painel')).text()).toContain('Histórico');
  expect(await (await admin.get(path + '/votacao')).text()).toContain('Chapa eleita');
  expect((await client.get(actions)).status()).toBe(403);
  expect((await client.post(actions, { data: finish })).status()).toBe(403);
  const following = (await submit(admin, update, { action: 'draft', school }, 303)).headers().location;
  const draft = await (await admin.get(following + '/ajustes')).json();
  expect(draft.station.terminals).toEqual([]);
  expect(draft.station.totals).toBeUndefined();
  expect(draft.slates).toEqual([]);
  expect(draft.rules).toEqual(done.rules);
});
