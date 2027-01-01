import type { Database } from './db';

// Verifica os dois papéis sem abrir uma sessão de votação nem criar registros na escola.
export async function checkDatabase(db: Database) {
  return db.transaction(async (q) => {
    await q('set transaction read only');
    const [runtime] = await q<{ safe: boolean }>(`
      select current_user = 'urna_runtime' and not rolsuper and not rolbypassrls
        and not rolinherit and not rolcreaterole and not rolcreatedb
        and not has_schema_privilege(current_user,'urna','USAGE')
        as safe from pg_roles where rolname = current_user`);
    if (!runtime?.safe) return false;
    await q('set local role urna_access');
    const [admin] = await q<{ ready: boolean }>(`
      select has_table_privilege('urna.schools','SELECT')
         and has_table_privilege('urna.import_formats','SELECT')
         and not has_table_privilege('urna.memberships','SELECT')
         and not has_table_privilege('urna.invitations','SELECT')
         and not has_function_privilege('urna.accept_invite(uuid)','EXECUTE')
         and not has_table_privilege('urna.round_reports','SELECT')
         and has_function_privilege('urna.historical_roll(uuid,uuid,uuid)','EXECUTE')
         and has_function_privilege('urna.report_index(uuid,uuid)','EXECUTE')
         and has_function_privilege('urna.station(uuid,uuid)','EXECUTE')
         and not exists (select from pg_class where relnamespace='urna'::regnamespace
           and relkind in ('r','p') and not relrowsecurity) as ready`);
    await q('set local role urna_kiosk');
    const [kiosk] = await q<{ ready: boolean }>(`
      select has_function_privilege('urna.terminal_state(text,text)','EXECUTE')
         and has_function_privilege('urna.vote_request(uuid,uuid,uuid,text,text,uuid,uuid)','EXECUTE')
         and not has_function_privilege('urna.historical_roll(uuid,uuid,uuid)','EXECUTE')
         and not has_function_privilege('urna.report_index(uuid,uuid)','EXECUTE')
         and not has_table_privilege('urna.students','SELECT')
         and not has_table_privilege('urna.ballots','SELECT') as ready`);
    return admin?.ready && kiosk?.ready;
  });
}

export async function checkAuth(url: string, key: string) {
  const response = await fetch(new URL('/auth/v1/settings', url), {
    headers: { apikey: key },
    signal: AbortSignal.timeout(5000),
    redirect: 'error',
  });
  if (!response.ok) return false;
  const settings = await response.json();
  return (
    settings.external?.email === true &&
    settings.mailer_autoconfirm === false &&
    settings.disable_signup === false
  );
}
