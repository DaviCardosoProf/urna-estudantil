import type { GroupReply, GroupRequest } from './server/testGroup';
export class SyncFailure extends Error {}
export async function groupCall(data: GroupRequest, signal?: AbortSignal): Promise<GroupReply> {
  const res = await fetch('/validacao/grupo', {
    method: 'POST',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: signal ?? AbortSignal.timeout(8000),
  });
  const reply = await res.json();
  if (!res.ok) throw new SyncFailure(reply.error || 'unavailable');
  return reply;
}
export function errorCode(e: unknown) {
  return e instanceof SyncFailure ? e.message : 'unavailable';
}
