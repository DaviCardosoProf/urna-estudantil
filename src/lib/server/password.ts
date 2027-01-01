import { createHash } from 'node:crypto';
import { error } from '@sveltejs/kit';

// Pwned Passwords recebe apenas os cinco primeiros dígitos do resumo da senha.
// A comparação do sufixo é local. Nunca armazene nem registre a consulta.
export async function checkNewPassword(password: string) {
  if (password.length < 12 || password.length > 128)
    error(400, 'Escolha uma senha de 12 a 128 caracteres.');
  const digest = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
  let found = false;
  try {
    const res = await fetch('https://api.pwnedpasswords.com/range/' + digest.slice(0, 5), {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'Urna-Estudantil' },
      signal: AbortSignal.timeout(5500),
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
    });
    if (!res.ok) throw Error();
    const entries = (await res.text()).trim().split(/\r?\n/);
    if (entries.length < 800 || !entries.every((row) => /^[A-Fa-f0-9]{35}:\d+$/.test(row)))
      throw Error();
    found = entries.some(
      (row) => row.slice(0, 35).toUpperCase() === digest.slice(5) && Number(row.slice(36)) > 0,
    );
  } catch {
    error(
      503,
      'Não foi possível verificar a segurança da senha. Tente criar a conta novamente em instantes.',
    );
  }
  if (found) error(400, 'Essa senha apareceu em vazamentos. Escolha outra, exclusiva para a Urna.');
}
