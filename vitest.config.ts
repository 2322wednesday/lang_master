import { defineConfig } from 'vitest/config';

export default defineConfig({
  // the deploy waits for these tests on a machine that can be a few times slower than this one
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'], testTimeout: 20_000 },
});
