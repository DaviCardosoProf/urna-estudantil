import { defineConfig } from '@playwright/test';
// O adaptador Node fixa ORIGIN ao carregar o módulo. Cada servidor usa uma porta
// efêmera e precisa de um processo próprio para preservar a verificação de origem.
const staging = '**/homologacao.spec.ts';
export default defineConfig({
  testDir: 'tests',
  timeout: 45000,
  workers: 1,
  reporter: 'list',
  projects: [
    { name: 'local', testIgnore: staging },
    { name: 'homologacao', testMatch: staging },
  ],
});
