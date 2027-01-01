import diagnostics from '../../../supabase/migrations/20261231141956_diagnostico_grupo.sql?raw';
import coverage from '../../../supabase/migrations/20261231131500_indices_eleicao.sql?raw';
import history from '../../../supabase/migrations/20261231103652_leitura_historica.sql?raw';
import ownership from '../../../supabase/migrations/20261230201110_administrador_por_escola.sql?raw';
import { checkedDatabase } from './embedded';
import supabaseCa from './supabase-ca.crt?raw';
import type { Identity } from '../access';
import type { PGlite } from '@electric-sql/pglite';
import schema from '../../../supabase/migrations/20261230121629_escolas_acessos.sql?raw';
import voting from '../../../supabase/migrations/20261230124126_voto_anonimo.sql?raw';
import students from '../../../supabase/migrations/20261230125701_estudantes_turmas.sql?raw';
import preparation from '../../../supabase/migrations/20261230131705_preparacao_eleicao.sql?raw';
import polling from '../../../supabase/migrations/20261230133626_votacao_presencial.sql?raw';
import results from '../../../supabase/migrations/20261230135821_apuracao_historico.sql?raw';
import formats from '../../../supabase/migrations/20261230150000_formatos_importacao.sql?raw';
import { resolve } from 'node:path';
import { error } from '@sveltejs/kit';

export type Query = <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;
export interface Database {
  transaction: <T>(fn: (query: Query) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
  snapshot?: () => Promise<Blob>;
}
export async function embedded(folder?: string): Promise<Database> {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg: PGlite = new PGlite(folder);
  await pg.waitReady;
  if (
    !(await pg.query<{ ready: boolean }>("select to_regclass('urna.schools') is not null as ready"))
      .rows[0].ready
  ) {
    await pg.transaction(async (tx) => {
      await tx.exec(schema);
      await tx.exec(`create schema local_auth;
     create table local_auth.users (id uuid primary key default gen_random_uuid(),email text unique not null, secret text not null);
     create table local_auth.sessions (digest text primary key, user_id uuid references local_auth.users, expires_at timestamptz not null);
     revoke all on schema local_auth from public;`);
    });
  }
  if (
    !(
      await pg.query<{ ready: boolean }>(
        "select to_regclass('urna.voting_rounds') is not null as ready",
      )
    ).rows[0].ready
  ) {
    await pg.transaction(async (tx) => {
      await tx.exec(voting);
    });
  }
  if (
    !(await pg.query<{ ready: boolean }>("select to_regclass('urna.students') is not null as ready"))
      .rows[0].ready
  ) {
    await pg.transaction(async (tx) => {
      await tx.exec(students);
    });
  }
  if (
    !(await pg.query<{ ready: boolean }>("select to_regclass('urna.slates') is not null as ready"))
      .rows[0].ready
  ) {
    await pg.transaction(async (tx) => {
      await tx.exec(preparation);
    });
  }
  if (
    !(
      await pg.query<{ ready: boolean }>(
        "select to_regclass('urna.pairing_codes') is not null as ready",
      )
    ).rows[0].ready
  ) {
    await pg.transaction(async (tx) => {
      await tx.exec(polling);
    });
  }
  if (
    !(await pg.query<{ ready: string | null }>("select to_regclass('urna.round_reports') as ready"))
      .rows[0].ready
  ) {
    await pg.transaction(async (tx) => {
      await tx.exec(results);
    });
  }
  if (
    !(
      await pg.query<{ ready: boolean }>(
        "select to_regclass('urna.import_formats') is not null as ready",
      )
    ).rows[0].ready
  ) {
    await pg.transaction(async (tx) => {
      await tx.exec(formats);
    });
  }
  const access = await pg.query<{ legacy: boolean }>(
    "select has_table_privilege('urna_access','urna.memberships','SELECT') as legacy",
  );
  if (access.rows[0].legacy) {
    await pg.transaction(async (tx) => {
      await tx.exec(ownership);
    });
  }
  const historical = await pg.query<{ ready: boolean }>(
    "select to_regprocedure('urna.historical_roll(uuid,uuid,uuid)') is not null as ready",
  );
  if (!historical.rows[0].ready) {
    await pg.transaction(async (tx) => {
      await tx.exec(history);
    });
  }
  if (
    !(
      await pg.query<{ ready: boolean }>(
        "select to_regclass('urna.attendance_school_round') is not null as ready",
      )
    ).rows[0].ready
  ) {
    await pg.transaction(async (tx) => {
      await tx.exec(coverage);
    });
  }
  if (
    !(
      await pg.query<{ ready: boolean }>(
        "select to_regclass('urna_ensaio.grupos') is not null as ready",
      )
    ).rows[0].ready
  ) {
    await pg.transaction(async (tx) => {
      await tx.exec(diagnostics);
    });
  }
  return checkedDatabase(pg, !folder);
}
// A raiz do Supavisor não integra a lista padrão do Node. Limite a confiança
// à conexão do banco no pooler oficial. O nome do servidor continua verificado.
export function postgresTls(url: string) {
  const { hostname } = new URL(url);
  return /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(hostname)
    ? { ca: supabaseCa, rejectUnauthorized: true }
    : ('verify-full' as const);
}
export async function remote(url: string): Promise<Database> {
  const { default: postgres } = await import('postgres');
  const client = postgres(url, {
    max: 2,
    prepare: false,
    ssl: postgresTls(url),
    idle_timeout: 15,
    connect_timeout: 8,
    max_lifetime: 300,
  });
  return {
    async transaction<T>(fn: (q: Query) => Promise<T>): Promise<T> {
      return (await client.begin((tx) =>
        fn(
          async <R>(s: string, p: unknown[] = []) =>
            Array.from(await tx.unsafe(s, p as never[])) as R[],
        ),
      )) as T;
    },
    close: () => client.end(),
  };
}
// Um único processo no modo local. A aplicação publicada precisa de conexão configurada.
const store = globalThis as typeof globalThis & { urnaDb?: Promise<Database> };
export function database() {
  if (!store.urnaDb) {
    const url = process.env.URNA_DATABASE_URL;
    if (url) {
      if (!process.env.URNA_SUPABASE_URL || !process.env.URNA_SUPABASE_PUBLISHABLE_KEY)
        throw Error('Configure o projeto de autenticação da nova Urna.');
      store.urnaDb = remote(url);
    } else {
      if (!import.meta.env.DEV && process.env.URNA_LOCAL !== '1')
        error(503, 'Configure a nova base da Urna.');
      if (process.env.URNA_SUPABASE_URL || process.env.URNA_SUPABASE_PUBLISHABLE_KEY)
        error(503, 'Defina URNA_DATABASE_URL.');
      store.urnaDb = embedded(process.env.URNA_MEMORY === '1' ? undefined : resolve('.urna-local'));
    }
  }
  return store.urnaDb;
}
export async function asUser<T>(person: Identity, fn: (q: Query) => Promise<T>, db?: Database) {
  const instance = db ?? (await database());
  return instance.transaction(async (query) => {
    await query("select set_config('urna.person',$1,true),set_config('urna.email',$2,true)", [
      person.id,
      person.email,
    ]);
    await query('set local role urna_access');
    await query('set local search_path=pg_catalog,urna');
    return fn(query);
  });
}
