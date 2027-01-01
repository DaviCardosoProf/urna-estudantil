/** Prévia local independente de projetos Supabase e de credenciais do terminal. */
Object.assign(process.env, {
  HOST: '127.0.0.1',
  PORT: '5280',
  BODY_SIZE_LIMIT: '4M',
  ORIGIN: 'http://127.0.0.1:5280',
  URNA_STAGE: '',
  URNA_LOCAL: '1',
  URNA_MEMORY: '0',
  URNA_DATABASE_URL: '',
  URNA_SUPABASE_URL: '',
  URNA_SUPABASE_PUBLISHABLE_KEY: '',
});
await import('../build/index.js');
process.once('sveltekit:shutdown', async () => {
  const store =
    /** @type {typeof globalThis & {urnaDb?: Promise<{close(): Promise<void>}>, urnaDemo?: Promise<{db:{close():Promise<void>}}>}} */ (
      globalThis
    );
  const db = await store.urnaDb;
  await db?.close();
  const demo = await store.urnaDemo;
  await demo?.db.close();
});
