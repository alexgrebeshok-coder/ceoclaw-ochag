import { defineConfig } from 'vitest/config';
import path from 'path';

/**
 * Isolated config for app/api route-level tests (__tests__/app-api-*.test.ts).
 *
 * Root vitest.config.ts fails to boot at all on this machine/lockfile state
 * (@vitejs/plugin-react@6 pulls a `vite/internal` export the installed vite
 * no longer provides — ERR_PACKAGE_PATH_NOT_EXPORTED). Route tests need
 * neither jsdom nor the React plugin, so bypass the broken root config with
 * a narrow one instead of patching it repo-wide (same pattern already used
 * by packages/pm-mcp-core/vitest.config.ts). Do not widen `include` to
 * component/hook tests — those need jsdom + React and belong to the root
 * config once it's fixed for real.
 */
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    setupFiles: [path.resolve(__dirname, './__tests__/setup.ts')],
    include: ['__tests__/app-api-*.test.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './'),
      '@ceoclaw/engine': path.resolve(__dirname, './packages/engine/src'),
      '@ceoclaw/pm-mcp-core': path.resolve(__dirname, './packages/pm-mcp-core/src'),
      '@ceoclaw/id-doc-draft': path.resolve(__dirname, './packages/id-doc-draft/src'),
      '@ceoclaw/business': path.resolve(__dirname, './packages/business/src'),
      '@ochag/family': path.resolve(__dirname, './packages/ochag/src'),
      '@freeclaude/coder': path.resolve(__dirname, './packages/freeclaude/src'),
      '@ceoclaw/ui': path.resolve(__dirname, './packages/ui/src'),
    },
  },
});
