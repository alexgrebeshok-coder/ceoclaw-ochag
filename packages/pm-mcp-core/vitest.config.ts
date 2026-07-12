import { defineConfig } from 'vitest/config';
import path from 'node:path';

/**
 * Isolated package config (node env) — does not load root React vitest config.
 * Pin vite peer at package level so vitest resolves module-runner correctly.
 */
export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    include: ['src/**/*.{test,spec}.ts'],
  },
  resolve: {
    alias: {
      '@ceoclaw/pm-mcp-core': path.resolve(__dirname, './src'),
    },
  },
});
