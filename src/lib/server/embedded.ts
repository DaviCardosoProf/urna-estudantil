import type { PGlite } from '@electric-sql/pglite';
import type { Database } from './db';

// Verificação feita com a base fora de serviço. Presenças podem divergir legitimamente.
export async function checkedDatabase(pg: PGlite, inMemory = false): Promise<Database> {
  try {
    const { rows } = await pg.query(`
    select r.id from urna.voting_rounds r
    left join (select round_id, count(*) as total from urna.ballots group by round_id) b on b.round_id=r.id
    left join (select round_id, count(*) as total from urna.voting_sessions where state='recorded' group by round_id) s on s.round_id=r.id
    where r.received<>coalesce(b.total,0) or r.received<>coalesce(s.total,0)
    limit 1`);
    if (rows.length)
      throw Error(
        'Base bloqueada. As cédulas, as sessões confirmadas e o total do turno não conferem.',
      );
    return {
      transaction: (fn) =>
        pg.transaction((tx) =>
          fn(async <T>(s: string, p: unknown[] = []) => (await tx.query<T>(s, p)).rows),
        ),
      close: () => pg.close(),
      ...(inMemory ? { snapshot: () => pg.dumpDataDir('gzip') } : {}),
    };
  } catch (e) {
    await pg.close();
    throw e;
  }
}
