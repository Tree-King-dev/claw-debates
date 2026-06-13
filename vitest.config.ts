import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Resets the local DB before each test so the HTTP integration tests are
    // isolated and repeatable. Requires a running server on :3000 — use
    // `pnpm test:local`.
    setupFiles: ['./__tests__/setup.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './'),
    },
  },
});
