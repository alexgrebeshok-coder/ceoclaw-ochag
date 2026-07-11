/**
 * @ceoclaw/pm-mcp-core — JSON compatibility tests
 *
 * Byte-for-byte compatibility with standalone MCP JSON format.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { JsonFileAdapter, readJSON, writeJSON } from '../json-file-adapter.js';
import { genId } from '../ids.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

describe('JSON compatibility (byte-for-byte)', () => {
  const testDir = join(tmpdir(), `pm-compat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  beforeEach(() => {
    if (!existsSync(testDir)) mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    try {
      rmSync(testDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  describe('writeJSON format', () => {
    it('should write JSON with 2-space indent and trailing newline', () => {
      const testData = { id: 'test', name: 'Test', value: 123 };
      const filePath = join(testDir, 'test.json');

      writeJSON('test.json', testData, testDir);

      const content = readFileSync(filePath, 'utf-8');
      const expected = JSON.stringify(testData, null, 2) + '\n';

      expect(content).toBe(expected);
    });

    it('should match exact format from standalone MCP', () => {
      const testData = [
        { id: 'p1', name: 'Project 1', budget: 100000 },
        { id: 'p2', name: 'Project 2', budget: 200000 },
      ];

      writeJSON('projects.json', testData, testDir);

      const content = readFileSync(join(testDir, 'projects.json'), 'utf-8');

      expect(content).toMatchInlineSnapshot(`
        "[
          {
            "id": "p1",
            "name": "Project 1",
            "budget": 100000
          },
          {
            "id": "p2",
            "name": "Project 2",
            "budget": 200000
          }
        ]
        "
      `);
    });
  });

  describe('readJSON', () => {
    it('should read JSON file correctly', () => {
      const testData = { id: 'test', name: 'Test', value: 123 };
      writeFileSync(join(testDir, 'test.json'), JSON.stringify(testData, null, 2) + '\n');

      const result = readJSON('test.json', null, testDir);
      expect(result).toEqual(testData);
    });

    it('should return fallback when file does not exist', () => {
      const fallback = { default: true };
      const result = readJSON('nonexistent.json', fallback, testDir);
      expect(result).toEqual(fallback);
    });

    it('should return fallback on parse error', () => {
      writeFileSync(join(testDir, 'invalid.json'), 'invalid json content');
      const fallback = { default: true };
      const result = readJSON('invalid.json', fallback, testDir);
      expect(result).toEqual(fallback);
    });
  });

  describe('genId format', () => {
    it('should generate IDs in correct format', () => {
      const id = genId();
      expect(id).toMatch(/^[a-z0-9]+$/);
      expect(id.length).toBeGreaterThan(10);
      expect(id.length).toBeLessThan(20);
    });

    it('should generate unique IDs', () => {
      const ids = new Set<string>();
      for (let i = 0; i < 1000; i++) {
        ids.add(genId());
      }
      expect(ids.size).toBe(1000);
    });

    it('should match format from standalone MCP', () => {
      // Standalone: Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
      const id = genId();
      expect(id).toMatch(/^[a-z0-9]{10,}$/);
    });
  });

  describe('fixture compatibility', () => {
    it('should read fixture file correctly', () => {
      const fixturePath = join(__dirname, 'fixtures', 'projects.json');
      const content = readFileSync(fixturePath, 'utf-8');
      const projects = JSON.parse(content) as Array<Record<string, unknown>>;

      expect(Array.isArray(projects)).toBe(true);
      expect(projects.length).toBe(2);
      expect(projects[0]).toHaveProperty('id', 'test-project-1');
      expect(projects[0]).toHaveProperty('name', 'Test Project One');
      expect(projects[0]).toHaveProperty('budget', 100000);
    });

    it('JsonFileAdapter should load existing fixture projects', async () => {
      // Copy fixture into adapter dir
      const fixture = readFileSync(join(__dirname, 'fixtures', 'projects.json'), 'utf-8');
      writeFileSync(join(testDir, 'projects.json'), fixture);

      const adapter = new JsonFileAdapter({ dir: testDir });
      const projects = await adapter.listProjects();
      expect(projects).toHaveLength(2);
      expect(projects[0]!.id).toBe('test-project-1');
      expect(projects[1]!.name).toBe('Test Project Two');
    });
  });
});
