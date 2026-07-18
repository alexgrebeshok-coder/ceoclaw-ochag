/**
 * @ceoclaw/pm-mcp-core — Factory tests
 *
 * PM_STORAGE_BACKEND flag behavior.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { createStorage } from '../factory.js';
import { JsonFileAdapter } from '../json-file-adapter.js';
import { CeoclawApiAdapter } from '../api-adapter.js';
import { DualAdapter } from '../dual-adapter.js';

const ENV_KEYS = [
  'PM_STORAGE_BACKEND',
  'CEOCLAW_API_URL',
  'CEOCLAW_API_KEY',
  'CEOCLAW_WORKSPACE_ID',
  'CEOCLAW_DEFAULT_DIRECTION',
] as const;

describe('createStorage factory', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of ENV_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  describe('default behavior (api/postgres, phase 3 cutover)', () => {
    it('should return CeoclawApiAdapter when PM_STORAGE_BACKEND is unset (with API creds)', () => {
      process.env.CEOCLAW_API_KEY = 'test-key';
      process.env.CEOCLAW_WORKSPACE_ID = 'test-workspace';
      const storage = createStorage();
      expect(storage).toBeInstanceOf(CeoclawApiAdapter);
    });

    it('should throw when PM_STORAGE_BACKEND is unset and API creds are missing', () => {
      expect(() => createStorage()).toThrow('CEOCLAW_API_KEY');
    });

    it('should return JsonFileAdapter when PM_STORAGE_BACKEND=json (explicit opt-out)', () => {
      process.env.PM_STORAGE_BACKEND = 'json';
      const storage = createStorage();
      expect(storage).toBeInstanceOf(JsonFileAdapter);
    });

    it('should use custom jsonDir when provided with explicit json backend', () => {
      const customDir = join(tmpdir(), `pm-custom-${Date.now()}`);
      const storage = createStorage({ backend: 'json', jsonDir: customDir });
      expect(storage).toBeInstanceOf(JsonFileAdapter);
    });
  });

  describe('api backend', () => {
    it('should return CeoclawApiAdapter when PM_STORAGE_BACKEND=api', () => {
      process.env.PM_STORAGE_BACKEND = 'api';
      process.env.CEOCLAW_API_KEY = 'test-key';
      process.env.CEOCLAW_WORKSPACE_ID = 'test-workspace';

      const storage = createStorage();
      expect(storage).toBeInstanceOf(CeoclawApiAdapter);
    });

    it('should accept options over env vars', () => {
      const storage = createStorage({
        backend: 'api',
        apiKey: 'override-key',
        workspaceId: 'override-workspace',
        apiUrl: 'http://override.local',
        defaultDirection: 'metallurgy',
      });

      expect(storage).toBeInstanceOf(CeoclawApiAdapter);
    });

    it('should throw when API key is missing', () => {
      expect(() => {
        createStorage({ backend: 'api', workspaceId: 'test-workspace' });
      }).toThrow('CEOCLAW_API_KEY');
    });

    it('should throw when workspace ID is missing', () => {
      expect(() => {
        createStorage({ backend: 'api', apiKey: 'test-key' });
      }).toThrow('CEOCLAW_WORKSPACE_ID');
    });
  });

  describe('dual backend', () => {
    it('should return DualAdapter when PM_STORAGE_BACKEND=dual', () => {
      process.env.PM_STORAGE_BACKEND = 'dual';
      process.env.CEOCLAW_API_KEY = 'test-key';
      process.env.CEOCLAW_WORKSPACE_ID = 'test-workspace';

      const storage = createStorage();
      expect(storage.constructor.name).toBe('DualAdapter');
    });

    it('should require API credentials like api backend', () => {
      process.env.PM_STORAGE_BACKEND = 'dual';
      delete process.env.CEOCLAW_API_KEY;

      expect(() => createStorage({ workspaceId: 'test-workspace' })).toThrow('CEOCLAW_API_KEY');
    });
  });

  describe('invalid backend', () => {
    it('should throw error for unknown backend', () => {
      process.env.PM_STORAGE_BACKEND = 'invalid';

      expect(() => createStorage()).toThrow('Unknown PM_STORAGE_BACKEND: invalid');
    });
  });
});
