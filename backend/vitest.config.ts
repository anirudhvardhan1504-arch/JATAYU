import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // Integration suites share SQLite files; serialize to avoid schema/write races.
    fileParallelism: false,
    testTimeout: 15000,
  },
});

