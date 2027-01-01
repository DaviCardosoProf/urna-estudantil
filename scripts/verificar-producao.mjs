import assert from 'node:assert/strict';
const root = 'https://urna-estudantil-oficial.vercel.app';
async function probe(path, status = 200, method = 'GET') {
  const response = await fetch(root + path, {
    method,
    redirect: 'manual',
    signal: AbortSignal.timeout(22000),
  });
  assert.equal(
    response.status,
    status,
    path + ' retornou HTTP ' + response.status + ' em vez de ' + status,
  );
  return response;
}
await probe('/saude', 204);
console.log('Auth, confirmação de e-mail e permissões do banco OK.');
for (const path of ['/', '/?acesso=criar', '/?acesso=confirmar', '/urna']) {
  const response = await probe(path);
  const page = await response.text();
  assert.ok(response.headers.get('cache-control')?.includes('no-store'));
  assert.ok(
    !/Homologação|Simular votação|Ambiente local|URNA_DATABASE_URL|sb_secret_|postgres(ql)?:\/\//.test(
      page,
    ),
  );
  if (path === '/')
    assert.ok(
      page.includes('Sua escolha.') &&
        page.includes('Administração') &&
        page.includes('Testar equipamento') &&
        page.includes('Como usar') &&
        page.includes('Sobre a Urna') &&
        page.includes('/urna-inicio.svg') &&
        page.includes('Entrar na urna'),
    );
  if (path.includes('confirmar'))
    assert.ok(
      page.includes('autocomplete="one-time-code"') &&
        page.includes('Confirmar e entrar') &&
        !page.includes('name="password"'),
    );
  if (path.includes('criar'))
    assert.ok(page.includes('Crie sua conta') && page.includes('minlength="12"'));
}
for (const [path, title] of [
  ['/validacao', 'Teste do equipamento'],
  ['/validacao?painel=1', 'Teste em grupo'],
]) {
  const r = await probe(path);
  assert.ok(r.headers.get('cache-control')?.includes('no-store'));
  assert.ok(!r.headers.get('set-cookie'));
  assert.ok((await r.text()).includes(title));
}
for (const [file, mime] of [
  ['urna-inicio.svg', 'image/svg+xml'],
  ['guia/inicio.png', 'image/png'],
  ['guia/estudantes.png', 'image/png'],
]) {
  const asset = await probe('/' + file, 200, 'HEAD');
  assert.ok(asset.headers.get('content-type')?.includes(mime));
}
const guide = await probe('/guia-das-seis-urnas.pdf');
assert.ok(guide.headers.get('content-type')?.includes('application/pdf'));
assert.equal(
  Buffer.from(await guide.arrayBuffer())
    .subarray(0, 5)
    .toString(),
  '%PDF-',
);
const times = await Promise.all(
  Array.from({ length: 6 }, async () => {
    const start = performance.now();
    const r = await probe('/validacao/rede?p=1', 204);
    assert.equal(r.headers.get('x-urna-servico'), 'oficial');
    assert.ok(Number(r.headers.get('x-urna-hora')) >= 1e12);
    assert.ok(!r.headers.get('set-cookie'));
    assert.ok(r.headers.get('cache-control')?.includes('no-store'));
    return Math.round(performance.now() - start);
  }),
);
console.log('Seis consultas simultâneas ao relógio oficial em ms', times.join(', '));
const confirmation = await probe('/auth/confirmar', 303);
assert.equal(new URL(confirmation.headers.get('location'), root).href, root + '/?confirmacao=pendente');
assert.equal(confirmation.headers.get('referrer-policy'), 'no-referrer');
const panel = await probe('/painel', 303);
assert.equal(new URL(panel.headers.get('location'), root).href, root + '/');
await probe('/urna/teste', 404);
await probe('/homologacao/status', 404);
if (!process.argv.includes('--somente-leitura')) await probe('/urna/voto', 403, 'POST');
for (const file of ['modelo-estudantes.csv', 'modelo-estudantes.xlsx', 'urna-painel.svg']) {
  const response = await probe('/' + file);
  assert.ok(!response.headers.get('content-type')?.includes('text/html'));
}
console.log(
  'Entrada, cadastro, modelos, painel e isolamento da urna conferidos. Nenhuma gravação ou envio de e-mail.',
);
