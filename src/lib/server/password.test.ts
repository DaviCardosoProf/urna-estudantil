import { it, expect, afterEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { checkNewPassword } from './password';
const sample = 'EXEMPLO-das-urnas-para-os-testes';
const hash = createHash('sha1').update(sample).digest('hex').toUpperCase();
function response(count: number) {
  const noise = Array.from({ length: 799 }, (_, i) => i.toString(16).padStart(35, '0') + ':0');
  return new Response([...noise, hash.slice(5) + ':' + count].join('\r\n'));
}
afterEach(() => vi.unstubAllGlobals());
it('confere apenas o prefixo no cadastro e desconsidera o preenchimento', async () => {
  const request = vi.fn(async () => response(0));
  vi.stubGlobal('fetch', request);
  await expect(checkNewPassword(sample)).resolves.toBeUndefined();
  expect(request).toHaveBeenCalledWith(
    'https://api.pwnedpasswords.com/range/' + hash.slice(0, 5),
    expect.objectContaining({
      headers: expect.objectContaining({ 'Add-Padding': 'true' }),
      redirect: 'error',
      credentials: 'omit',
    }),
  );
  expect(JSON.stringify(request.mock.calls)).not.toContain(hash.slice(5));
  expect(JSON.stringify(request.mock.calls)).not.toContain(sample);
});
it('recusa senhas curtas e comprometidas', async () => {
  const request = vi.fn(async () => response(19));
  vi.stubGlobal('fetch', request);
  await expect(checkNewPassword('curta')).rejects.toMatchObject({ status: 400 });
  expect(request).not.toHaveBeenCalled();
  await expect(checkNewPassword(sample)).rejects.toMatchObject({ status: 400 });
});
it('falhas de rede e respostas inválidas não liberam a criação da conta', async () => {
  for (const fetcher of [
    () => new Response('indisponível'),
    () => new Response('', { status: 503 }),
    () => Promise.reject(Error('offline')),
  ]) {
    vi.stubGlobal('fetch', fetcher);
    await expect(checkNewPassword(sample)).rejects.toMatchObject({ status: 503 });
  }
});
