import { error } from '@sveltejs/kit';
import { z } from 'zod';
export function identifier(input: unknown): string {
  const id = z.uuid().safeParse(input);
  if (!id.success) error(400, 'Identificador inválido.');
  return id.data;
}
export function contact(input: unknown): string {
  const address = z.string().trim().max(254).email().safeParse(input);
  if (!address.success) error(400, 'Confira o endereço de e-mail.');
  return address.data.toLowerCase();
}
export function label(input: unknown): string {
  const name = z.string().trim().min(2).max(100).safeParse(input);
  if (!name.success) error(400, 'Use um nome com 2 a 100 caracteres.');
  return name.data;
}
