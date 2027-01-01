import { error, json } from '@sveltejs/kit';
import { database } from '../../../lib/server/db';
import { terminalState, keyCookie, makeKey } from '../../../lib/server/polling';
import type { RequestHandler } from './$types';
export const POST: RequestHandler = async (e) => {
  if (e.request.headers.get('origin') !== e.url.origin) error(403);
  const db = await database();
  let key = e.cookies.get(keyCookie);
  if (key) {
    const state = await terminalState(db, key);
    if (state.state !== 'blocked' || !e.url.searchParams.has('novo')) return json(state);
  }
  key = makeKey();
  const state = await terminalState(db, key);
  e.cookies.set(keyCookie, key, {
    httpOnly: true,
    path: '/urna',
    sameSite: 'strict',
    secure: e.url.protocol === 'https:',
    maxAge: 365 * 86400,
  });
  return json(state);
};
