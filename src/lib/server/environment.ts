// Produção tem identidade fixa e nunca compartilha o banco com builds de teste.
const officialRef = 'qdjvmklybhxfpelpvmkz';
const officialApp = 'prj_MXc5VEWYotwopabj127sMkaPP3gv';
type Settings = Record<string, string | undefined>;
export function homologation(env: Settings = process.env) {
  return env.URNA_STAGE === 'homologacao';
}
export function production(env: Settings = process.env) {
  return env.URNA_STAGE === 'producao';
}
export function previewProject(env: Settings = process.env) {
  return homologation(env) && hostingProject(env);
}
function hostingProject(env: Settings) {
  const hosted = env.VERCEL === '1' || !!env.VERCEL_ENV;

  if (
    env.URNA_LOCAL === '1' ||
    env.URNA_MEMORY === '1' ||
    (production(env)
      ? env.VERCEL !== '1' ||
        env.VERCEL_ENV !== 'production' ||
        env.VERCEL_PROJECT_ID !== officialApp ||
        (env.VERCEL_TARGET_ENV && env.VERCEL_TARGET_ENV !== 'production')
      : !homologation(env) || (hosted && env.VERCEL_ENV !== 'preview'))
  )
    return false;

  const project = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(env.URNA_SUPABASE_URL ?? '')?.[1];
  if (!project || !/^sb_publishable_[\w-]+$/.test(env.URNA_SUPABASE_PUBLISHABLE_KEY ?? ''))
    return false;
  if (production(env) !== (project === officialRef)) return false;
  return project;
}

export function validHosting(env: Settings = process.env) {
  if (env.VERCEL !== '1' && !env.VERCEL_ENV && !env.URNA_STAGE)
    return !env.URNA_DATABASE_URL && !env.URNA_SUPABASE_URL && !env.URNA_SUPABASE_PUBLISHABLE_KEY;
  const project = hostingProject(env);
  if (!project) return false;
  let db: URL;
  try {
    db = new URL(env.URNA_DATABASE_URL ?? '');
  } catch {
    return false;
  }
  return (
    ['postgresql:', 'postgres:'].includes(db.protocol) &&
    db.username === 'urna_runtime.' + project &&
    !!db.password &&
    /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(db.hostname) &&
    db.port === '6543' &&
    db.pathname === '/postgres' &&
    !db.search &&
    !db.hash
  );
}
