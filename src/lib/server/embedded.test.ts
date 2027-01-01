import { expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { checkedDatabase } from './embedded';
import { embedded } from './db';
import { prepareExamples } from './rehearsal';
it('bloqueia a restauração se faltar uma cédula ou uma confirmação, mesmo com a chamada zerada', async () => {
  const db = await embedded();
  try {
    const {
      examples: [a],
    } = await prepareExamples(db);
    await db.transaction((q) => q('update urna.voting_rounds set received=1 where id=$1', [a.round]));
    const copy = async () => new PGlite({ loadDataDir: await db.snapshot!() });
    await expect(checkedDatabase(await copy())).rejects.toThrow(/Base bloqueada/);
    await db.transaction((q) =>
      q(
        'insert into urna.ballots(round_id,choice_id) select round_id,id from urna.round_choices where round_id=$1 limit 1',
        [a.round],
      ),
    );
    await expect(checkedDatabase(await copy())).rejects.toThrow(/Base bloqueada/);
  } finally {
    await db.close();
  }
}, 45000);
