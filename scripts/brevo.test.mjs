import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkTemplate, changes, configure, verifyLogin } from './brevo.mjs';

const target = { project_ref: 'qdjvmklybhxfpelpvmkz', project_name: 'urna-estudantil' };
const input = {
  from: 'urna@example.test',
  login: 'ensaio@smtp-brevo.com',
  key: 'somente-ensaio-local',
};

test('confirmação em português com código do Supabase e sem links', checkTemplate);
test('recusa outro projeto, alterações de URL ou outros recursos', () => {
  assert.throws(() => changes({ target: { ...target, project_ref: 'outro' }, changes: [] }, 'smtp'));
  for (const field of ['auth.site_url', 'auth.email.enable_confirmations', 'storage.enabled'])
    assert.throws(() =>
      changes({ target, changes: [{ path: field.split('.'), declared: true }] }, 'smtp'),
    );
  const changeset = [
    { path: ['auth', 'email', 'smtp', 'host'], declared: true },
    { path: ['db', 'port'], declared: false },
  ];
  assert.deepEqual(changes({ target, changes: changeset }, 'smtp'), ['auth.email.smtp.host']);
  assert.throws(() => changes({ target, changes: changeset }, 'modelo'));
});

test('usa STARTTLS e verifica o login sem enviar mensagens ou imprimir a chave em erros', async () => {
  let closed = false;
  await assert.rejects(
    verifyLogin(input, (options) => {
      assert.equal(options.host, 'smtp-relay.brevo.com');
      assert.equal(options.port, 587);
      assert.equal(options.requireTLS, true);
      assert.equal(options.tls.rejectUnauthorized, true);
      assert.equal(options.auth.user, input.login);
      return {
        verify: async () => {
          throw Error(input.key);
        },
        close: () => {
          closed = true;
        },
      };
    }),
    (error) => error.message.includes('autenticar') && !error.message.includes(input.key),
  );
  assert.ok(closed);
  await assert.rejects(
    verifyLogin({ ...input, key: 'xkeysib-api-key' }, () => assert.fail()),
    /chave SMTP/,
  );
  await assert.rejects(
    verifyLogin({ ...input, from: input.login }, () => assert.fail()),
    /remetente/,
  );
});

test('login inválido ou recusa local impede qualquer gravação', async () => {
  const readOnly = (_, apply) => {
    assert.equal(apply, false);
    return ['alteração'];
  };
  await assert.rejects(
    configure(
      input,
      () => assert.fail(),
      readOnly,
      async () => {
        throw Error('login recusado');
      },
    ),
    /login recusado/,
  );
  assert.equal(
    await configure(
      input,
      () => false,
      readOnly,
      async () => {},
    ),
    false,
  );
});

test('verifica o SMTP antes do modelo e limita as credenciais à sua etapa', async () => {
  const calls = [];
  const run = (step, apply, values) => {
    assert.equal(values?.URNA_BREVO_KEY, step === 'smtp' ? input.key : undefined);
    if (apply) calls.push(step);
    return calls.includes(step) ? [] : ['alteração'];
  };
  assert.ok(
    await configure(
      input,
      () => true,
      run,
      async () => {},
    ),
  );
  assert.deepEqual(calls, ['smtp', 'modelo']);
  const blocked = (step, apply) => {
    if (apply) assert.equal(step, 'smtp');
    return ['pendente'];
  };
  await assert.rejects(
    configure(
      input,
      () => true,
      blocked,
      async () => {},
    ),
    /divergente/,
  );
});
