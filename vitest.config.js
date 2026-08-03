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
    // ...but a single fork still interleaves files by default, and every file's
    // beforeAll/afterAll reconnects and tears down the one global mongoose
    // connection. Overlapping files then query each other's database or lose
    // the socket mid-request, which showed up as rare, unrelated-looking
    // failures. Run the files one at a time.
    fileParallelism: false,
  },
});
