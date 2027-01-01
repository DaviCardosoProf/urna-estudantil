import { describe, it, expect, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';
import { awaitConfirmation, pendingEmail, confirmEmail } from './confirmation';
const email = 'urna@example.test';
function fixture(token = '000 345') {
  const jar = new Map<string, string>();
  const auth = { verifyOtp: vi.fn(), resend: vi.fn() };
  const set = vi.fn((key: string, value: string) => jar.set(key, value));
  const event = {
    locals: { supabase: { auth } },
    cookies: { get: (key: string) => jar.get(key), set, delete: (key: string) => jar.delete(key) },
  } as unknown as RequestEvent;
  const form = new FormData();
  form.set('email', email);
  form.set('token', token);
  return { auth, event, form, set };
}
describe('confirmação de e-mail', () => {
  it('preenche o e-mail sem gravar o código e abre o painel somente com a sessão confirmada', async () => {
    const { event, auth, form, set } = fixture();
    try {
      awaitConfirmation(event, email);
    } catch (e) {
      expect(e).toMatchObject({ status: 303, location: '/?acesso=confirmar' });
    }
    expect(set).toHaveBeenCalledWith(
      '__Host-urna-confirmacao',
      email,
      expect.objectContaining({ httpOnly: true, secure: true, maxAge: 3600 }),
    );
    expect(pendingEmail(event)).toBe(email);
    auth.verifyOtp.mockResolvedValue({
      data: { session: { user: { email, email_confirmed_at: 'today' } } },
      error: null,
    });
    await expect(confirmEmail(event, form, false)).rejects.toMatchObject({
      status: 303,
      location: '/painel',
    });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: 'email', email, token: '000345' });
    expect(pendingEmail(event)).toBe('');
  });
  it('recusa códigos malformados sem consultar o serviço', async () => {
    const { event, auth, form } = fixture('123ab');
    await expect(confirmEmail(event, form, false)).rejects.toMatchObject({ status: 400 });
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });
  it('exige sessão correspondente e preserva o limite de tentativas', async () => {
    const { event, auth, form } = fixture('00245678');
    for (const result of [
      { data: { session: null }, error: null },
      {
        data: { session: { user: { email: 'outra@example.test', email_confirmed_at: 'today' } } },
        error: null,
      },
      { data: {}, error: { status: 429 } },
    ]) {
      auth.verifyOtp.mockResolvedValueOnce(result);
      await expect(confirmEmail(event, form, false)).rejects.toMatchObject({
        status: result.error?.status ?? 400,
      });
    }
  });
  it('permite reenvio só para a conta pendente e nunca chama verificação ao reenviar', async () => {
    const { event, auth, form } = fixture();
    await expect(confirmEmail(event, form, true)).rejects.toMatchObject({ status: 400 });
    expect(auth.resend).not.toHaveBeenCalled();
    expect(() => awaitConfirmation(event, email)).toThrow();
    auth.resend.mockResolvedValue({ error: null });
    expect(await confirmEmail(event, form, true)).toEqual({ resent: true });
    expect(auth.resend).toHaveBeenCalledWith({ type: 'signup', email });
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });
});
