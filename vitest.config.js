import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['tests/setup.js'],
    // Test files share one database, so run them one at a time
    fileParallelism: false,
    // The database (Neon free tier) can take a few seconds to wake up
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
