import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Database } from './db';
import type { VoteCommand, VoteReply } from '../voting';

export const voteCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('start') }),
  z.strictObject({ action: z.literal('cast'), session: z.uuid(), choice: z.uuid() }),
  z.strictObject({ action: z.enum(['status', 'cancel']), session: z.uuid() }),
]);
export type Scope = { school: string; election: string; round: string };
export const deviceHash = (key: string) => createHash('sha256').update(key).digest('hex');
export async function vote(
  db: Database,
  scope: Scope,
  key: string,
  cmd: VoteCommand,
): Promise<VoteReply> {
  return db.transaction(async (q) => {
    await q('set local role urna_kiosk');
    const [row] = await q<{ reply: VoteReply }>(
      'select urna.vote_request($1,$2,$3,$4,$5,$6,$7) as reply',
      [
        scope.school,
        scope.election,
        scope.round,
        deviceHash(key),
        cmd.action,
        cmd.action === 'start' ? null : cmd.session,
        cmd.action === 'cast' ? cmd.choice : null,
      ],
    );
    return row.reply;
  });
}
