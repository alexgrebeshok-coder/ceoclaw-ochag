/**
 * @ceoclaw/pm-mcp-core — Storage adapter factory
 *
 * Reads PM_STORAGE_BACKEND env var and returns appropriate adapter.
 * - 'json' (default if unset) — JsonFileAdapter
 * - 'api' — CeoclawApiAdapter (requires CEOCLAW_API_KEY + CEOCLAW_WORKSPACE_ID)
 * - 'dual' — DualAdapter (json primary + api best-effort mirror)
 */

import type { StorageAdapter, StorageOptions } from './contract.js';
import { JsonFileAdapter } from './json-file-adapter.js';
import { CeoclawApiAdapter } from './api-adapter.js';
import { DualAdapter } from './dual-adapter.js';

export type PmStorageBackend = 'json' | 'api' | 'dual';

/**
 * Create StorageAdapter based on PM_STORAGE_BACKEND (default: json).
 */
export function createStorage(opts?: StorageOptions): StorageAdapter {
  const raw = opts?.backend ?? process.env.PM_STORAGE_BACKEND ?? 'json';
  const backend = String(raw).toLowerCase() as PmStorageBackend;

  switch (backend) {
    case 'json':
      return new JsonFileAdapter({ dir: opts?.jsonDir });
    case 'api':
      return new CeoclawApiAdapter({
        apiUrl: opts?.apiUrl,
        apiKey: opts?.apiKey,
        workspaceId: opts?.workspaceId,
        defaultDirection: opts?.defaultDirection,
      });
    case 'dual':
      return new DualAdapter({
        json: { dir: opts?.jsonDir },
        api: {
          apiUrl: opts?.apiUrl,
          apiKey: opts?.apiKey,
          workspaceId: opts?.workspaceId,
          defaultDirection: opts?.defaultDirection,
        },
      });
    default:
      throw new Error(`Unknown PM_STORAGE_BACKEND: ${backend}`);
  }
}
