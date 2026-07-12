import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: { environment: 'node', globals: false, include: ['src/**/*.{test,spec}.ts'] },
  resolve: {
    alias: {
      '@ceoclaw/video-evidence-adapter': path.resolve(__dirname, './src'),
    },
  },
});
