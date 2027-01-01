// Somente dados fictícios produzidos pelo ensaio local. Nenhum destino externo.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { checkedDatabase } from '../src/lib/server/embedded.ts';
import assert from 'node:assert/strict';

const tables = [
  'schools',
  'elections',
  'memberships',
  'invitations',
  'files',
  'students',
  'import_formats',
  'slates',
  'voter_exceptions',
  'election_snapshot',
  'voting_rounds',
  'round_choices',
  'voting_devices',
  'voting_sessions',
  'ballots',
  'attendance',
  'round_reports',
  'pairing_codes',
];
function exportSql() {
  const fields = tables.map(
    (t) =>
      `'${t}',(select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]') from urna.${t} t)`,
  );
  return `select (select count(*) from pg_class where relnamespace='urna'::regnamespace and relkind='r') as total, jsonb_build_object(${fields.join(',')}) as dados`;
}
export async function recover(source, testPostgres = false) {
  assert.equal(process.env.URNA_MEMORY, '1');
  assert.equal(process.env.URNA_DATABASE_URL, '');
  const [snapshot] = await source.transaction((q) => q(exportSql()));
  assert.equal(Number(snapshot?.total), tables.length);
  const data = snapshot.dados;
  assert.ok(
    data && !data.voting_rounds.some((r) => r.phase === 'open'),
    'Pause a votação antes de conferir uma cópia.',
  );
  const db = new PGlite();
  try {
    for (const f of readdirSync('supabase/migrations')
      .filter((n) => n.endsWith('.sql'))
      .sort()) {
      await db.transaction((tx) => tx.exec(readFileSync('supabase/migrations/' + f, 'utf8')));
    }
    await db.transaction(async (tx) => {
      // O gatilho copia regras da escola em eleições novas. No restauro preservamos as originais.
      await tx.exec('alter table urna.elections disable trigger election_defaults');
      for (const name of tables) {
        assert.ok(Array.isArray(data[name]));
        if (data[name].length)
          await tx.query(
            `insert into urna.${name} select * from jsonb_populate_recordset(null::urna.${name},$1::jsonb)`,
            [JSON.stringify(data[name])],
          );
      }
      await tx.exec('alter table urna.elections enable trigger election_defaults');
      for (const name of tables) {
        const rows = (await tx.query(`select to_jsonb(t) as item from urna.${name} t`)).rows;
        // Comparação de multiconjuntos sem depender da colação entre servidores.
        const canonical = (arr) =>
          arr
            .map((v) =>
              JSON.stringify(v, (_k, val) =>
                val && typeof val === 'object' && !Array.isArray(val)
                  ? Object.fromEntries(
                      Object.keys(val)
                        .sort()
                        .map((k) => [k, val[k]]),
                    )
                  : val,
              ),
            )
            .sort();
        assert.ok(
          JSON.stringify(canonical(rows.map((r) => r.item))) === JSON.stringify(canonical(data[name])),
          `Divergência em ${name}`,
        );
      }
    });
    const checked = await checkedDatabase(db);
    await checked.transaction(async (q) => {
      for (const r of data.round_reports) {
        const owner = data.schools.find((s) => s.id === r.school_id)?.owner_id;
        await q("select set_config('urna.person',$1,true)", [owner]);
        await q('set local role urna_access');
        const [totals] = await q(
          'select count(*)::int as total,count(*) filter(where present)::int as marked from urna.historical_roll($1,$2,$3)',
          [r.school_id, r.election_id, r.round_id],
        );
        assert.equal(totals.total, r.body.eligible);
        assert.equal(totals.marked, r.body.present);
        const votes = data.ballots.filter((b) => b.round_id === r.round_id);
        assert.equal(votes.length, r.body.received);
        const options = data.round_choices
          .filter((c) => c.round_id === r.round_id)
          .sort((a, b) => a.position - b.position);
        assert.deepEqual(
          options.map((c) => votes.filter((b) => b.choice_id === c.id).length),
          r.body.scores.map((s) => s.votes),
        );
        await q('reset role');
      }
    });
    console.log(
      'Restauração em memória conferida.',
      tables.length,
      'tabelas,',
      data.schools.length,
      'escolas,',
      data.ballots.length,
      'cédulas,',
      data.round_reports.length,
      'relatórios.',
    );
  } finally {
    if (!db.closed) await db.close();
  }
  if (testPostgres) {
    const { drill } = await import('./recuperacao-postgres.mjs');
    await drill(data, tables, '.urna-recuperacao/estrutura.sql');
  }
}
