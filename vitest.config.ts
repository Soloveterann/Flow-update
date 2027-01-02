import {defineConfig} from 'vitest/config';

// Unit tests only; e2e/ is run by Playwright (npm run test:e2e).
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
