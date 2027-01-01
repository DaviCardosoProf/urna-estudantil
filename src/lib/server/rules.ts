import { error } from '@sveltejs/kit';
import { z } from 'zod';
import type { Query } from './db';
import type { Rules } from '../preparation';

export const rules = z.strictObject({
  victory: z.enum(['absolute', 'simple']),
  single: z.enum(['direct', 'approval']),
  tie: z.enum(['vote', 'school']),
});

export async function saveDefaults(q: Query, sid: string, next: Rules, previous: Rules) {
  const saved = await q(
    'update schools set election_defaults=$2::text::jsonb where id=$1 and election_defaults=$3::text::jsonb returning id',
    [sid, JSON.stringify(next), JSON.stringify(previous)],
  );
  if (!saved.length) error(409, 'Os padrões da escola mudaram. Atualize para conferi-los.');
}
