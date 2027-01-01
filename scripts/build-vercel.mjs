// Também funciona no PowerShell, sem definir variáveis persistentes no computador.
process.env.URNA_BUILD = 'vercel';
const { createBuilder } = await import('vite');
const builder = await createBuilder();
await builder.buildApp();
