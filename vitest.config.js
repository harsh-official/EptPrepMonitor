import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    testTimeout: 30000,
    hookTimeout: 30000,
    include: ['server/tests/**/*.test.js'],
    // One fork for all test files keeps MongoMemoryServer shared and fast
    pool: 'forks',
    forks: { singleFork: true },
  },
});
