import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { createTransport } from 'nodemailer';
import { z } from 'zod';

const ref = 'qdjvmklybhxfpelpvmkz';
const name = 'urna-estudantil';
const host = 'smtp-relay.brevo.com';
const root = new URL('../', import.meta.url);
const file = (path) => readFileSync(new URL(path, root), 'utf8');
const subject = 'Seu código de confirmação da Urna Estudantil';
const allowed = {
  smtp: new Set(
    ['enabled', 'host', 'port', 'sender_name', 'admin_email', 'user', 'pass']
      .map((field) => 'auth.email.smtp.' + field)
      .concat('auth.rate_limit.email_sent'),
  ),
  modelo: new Set([
    'auth.email.template.confirmation.subject',
    'auth.email.template.confirmation.content',
  ]),
};

export function checkTemplate() {
  const html = file('supabase/templates/confirmation.html');
  if (
    !file('supabase/config.toml').includes('subject = "' + subject + '"') ||
    !html.includes('<html lang="pt-BR">') ||
    !html.includes('Confirme seu e-mail') ||
    html.match(/{{\s*\.Token\s*}}/g)?.length !== 1 ||
    /href\s*=|\.ConfirmationURL|\.TokenHash/i.test(html) ||
    /<script|<form|<iframe|src\s*=/i.test(html)
  )
    throw Error('Confira o modelo em português e seu código de confirmação.');
}

export function changes(report, step) {
  if (
    report?.target?.project_ref !== ref ||
    (report.target.project_name && report.target.project_name !== name) ||
    !Array.isArray(report.changes)
  )
    throw Error('A CLI não confirmou o projeto oficial da Urna.');
  const paths = report.changes.filter((c) => c.declared !== false).map((c) => c.path.join('.'));
  if (paths.some((path) => !allowed[step].has(path)))
    throw Error('Há alterações fora do envio de e-mail. Confira o resultado de supabase config diff.');
  return paths;
}

// O comando é fixo. Nunca copie dados de entrada para os argumentos, erros ou arquivos.
function cli(step, apply, credentials = {}) {
  const env = { ...process.env, ...credentials };
  delete env.SUPABASE_CLI_BINARY_OVERRIDE;
  delete env.SUPABASE_YES;
  const cmd =
    'supabase config ' +
    (apply ? 'push --yes' : 'diff') +
    ' --output-format json --agent yes --remote=' +
    ref +
    (step === 'smtp' ? ' --workdir scripts/brevo' : '');
  const result = spawnSync(cmd, {
    cwd: root,
    shell: true,
    windowsHide: true,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 90000,
  });
  if (result.status !== 0) {
    const reason = (result.stdout ?? '') + (result.stderr ?? '');
    if (/entitlement_required/i.test(reason))
      throw Error('O Supabase ainda não liberou o modelo. Confira o SMTP próprio.');
    if (/not logged in|access token not provided|unauthorized/i.test(reason))
      throw Error('Entre na CLI com npx --yes supabase@3.8.0 login.');
    throw Error('Falha na etapa de ' + step + '. Confira o Auth da Urna antes de repetir.');
  }
  if (apply) return;
  const line = result.stdout.split(/\r?\n/).find((s) => s.startsWith('{"schema_version"'));
  if (!line) throw Error('Não foi possível conferir a comparação da CLI.');
  return changes(JSON.parse(line), step);
}

export async function verifyLogin({ from, login, key }, transport = createTransport) {
  if (
    !z.email().safeParse(from).success ||
    !z.email().safeParse(login).success ||
    /@smtp-brevo\.com$/i.test(from)
  )
    throw Error('Use o remetente verificado e o login SMTP indicado na página SMTP do Brevo.');
  if (!key || /\s/.test(key) || /^xkeysib-/i.test(key))
    throw Error('Informe uma chave SMTP válida do Brevo.');
  const server = transport({
    host,
    port: 587,
    secure: false,
    requireTLS: true,
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    auth: { user: login, pass: key },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 20000,
  });
  try {
    if (!(await server.verify())) throw Error();
  } catch {
    throw Error('Não consegui autenticar no Brevo. Confira a rede, o login SMTP e a chave SMTP.');
  } finally {
    server.close();
  }
}

export async function configure(input, confirm, run = cli, authenticate = verifyLogin) {
  checkTemplate();
  run('modelo', false);
  await authenticate(input);
  const values = {
    URNA_BREVO_FROM: input.from,
    URNA_BREVO_LOGIN: input.login,
    URNA_BREVO_KEY: input.key,
  };
  const pending = run('smtp', false, values);
  if (!(await confirm())) return false;
  if (pending.length) {
    run('smtp', true, values);
    if (run('smtp', false, values).length)
      throw Error('SMTP ainda divergente. Confira os dados no Supabase.');
  }
  // A API libera a personalização de e-mails depois de ativar o servidor próprio.
  // A CLI compara o corpo HTML somente no push e nunca devolve a senha no diff.
  run('modelo', false);
  run('modelo', true);
  if (run('modelo', false).length) throw Error('Confira o assunto do e-mail no Supabase.');
  return true;
}

async function main() {
  if (process.argv.includes('--conferir')) {
    checkTemplate();
    const diff = cli('modelo', false);
    console.log(
      name,
      diff.length ? 'Assunto em português pendente.' : 'Assunto em português conferido.',
    );
    console.log('Modelo local validado. Sem alteração remota ou envio.');
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw Error('Abra um terminal interativo nesta pasta.');
  console.log('Urna Estudantil · Brevo · projeto oficial');
  console.log(
    'Use o endereço já verificado e a chave SMTP em https://app.brevo.com/settings/keys/smtp',
  );
  let muted = false;
  const output = new Writable({
    write(data, _, next) {
      if (!muted) process.stdout.write(data);
      next();
    },
  });
  const prompt = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  try {
    const from = (await prompt.question('Remetente verificado: ')).trim();
    const login = (await prompt.question('Login SMTP: ')).trim();
    process.stdout.write('Chave SMTP (oculta): ');
    muted = true;
    const key = (await prompt.question('')).trim();
    muted = false;
    console.log('\nConferindo o projeto e a autenticação com o Brevo…');
    const ok = await configure({ from, login, key }, async () => {
      console.log(
        name,
        '· Urna Estudantil <' + from + '> · 10 e-mails/hora · confirmação em português',
      );
      return /^s(im)?$/i.test((await prompt.question('Ativar no projeto oficial? [s/N] ')).trim());
    });
    console.log(
      ok
        ? 'Configuração aplicada. Confira a entrega criando uma conta de teste na Urna.'
        : 'Cancelado sem alterações.',
    );
  } finally {
    prompt.close();
  }
}

if (import.meta.main)
  main().catch((err) => {
    console.error(err instanceof SyntaxError ? 'Resposta inesperada da CLI.' : err.message);
    process.exitCode = 1;
  });
