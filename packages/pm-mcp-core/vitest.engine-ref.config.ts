import { defineConfig } from 'vitest/config';
import path from 'node:path';

/**
 * Runs engine reference-wiring tests against @ceoclaw/pm-mcp-core.
 * Isolated from root vitest (broken vite peer chain on monorepo root).
 */
export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    include: [
      'src/**/*.{test,spec}.ts',
      '../engine/src/runtime/__tests__/pyrfor-ceoclaw-mcp-fc.test.ts',
    ],
  },
  resolve: {
    alias: {
      '@ceoclaw/pm-mcp-core': path.resolve(__dirname, './src/index.ts'),
    },
  },
});
