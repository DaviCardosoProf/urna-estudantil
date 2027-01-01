import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import node from '@sveltejs/adapter-node';
import vercel from '@sveltejs/adapter-vercel';

const hosted = process.env.VERCEL === '1' || process.env.URNA_BUILD === 'vercel';
export default defineConfig({
  plugins: [
    sveltekit({ adapter: hosted ? vercel({ runtime: 'nodejs24.x', regions: ['gru1'] }) : node() }),
  ],
  optimizeDeps: { include: ['@e965/xlsx'] },
  server: {
    fs: { deny: ['.env', '.env.*', '**/.urna*/**', '**/.git/**', '*.pem'] },
    watch: { ignored: ['**/.urna*/**'] },
  },
  test: { include: ['src/**/*.test.ts'], testTimeout: 30000, hookTimeout: 35000 },
});
