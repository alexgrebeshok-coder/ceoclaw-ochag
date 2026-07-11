/**
 * @ceoclaw/pm-mcp-core — Normalization tests
 *
 * id/taskId dual-contract and status normalization.
 */

import { describe, it, expect } from 'vitest';

import { normalizeTaskId, normalizeStatusToApi, normalizeStatusToJson, isValidTaskStatus } from '../normalize.js';
import type { TaskUpdateInput } from '../types.js';

describe('id/taskId normalization', () => {
  describe('normalizeTaskId', () => {
    it('should extract id when present', () => {
      const input: TaskUpdateInput = { id: 'task-123', status: 'done' };
      expect(normalizeTaskId(input)).toBe('task-123');
    });

    it('should extract taskId when id is absent', () => {
      const input: TaskUpdateInput = { taskId: 'task-456', status: 'done' };
      expect(normalizeTaskId(input)).toBe('task-456');
    });

    it('should prioritize id over taskId when both present', () => {
      const input: TaskUpdateInput = { id: 'task-123', taskId: 'task-456', status: 'done' };
      expect(normalizeTaskId(input)).toBe('task-123');
    });

    it('should return undefined when neither present', () => {
      const input: TaskUpdateInput = { status: 'done' };
      expect(normalizeTaskId(input)).toBeUndefined();
    });
  });
});

describe('status normalization', () => {
  describe('normalizeStatusToApi', () => {
    it('should normalize in-progress to in_progress', () => {
      expect(normalizeStatusToApi('in-progress')).toBe('in_progress');
    });

    it('should pass through other statuses', () => {
      expect(normalizeStatusToApi('todo')).toBe('todo');
      expect(normalizeStatusToApi('done')).toBe('done');
      expect(normalizeStatusToApi('blocked')).toBe('blocked');
    });

    it('should pass through unknown statuses', () => {
      expect(normalizeStatusToApi('unknown')).toBe('unknown');
    });
  });

  describe('normalizeStatusToJson', () => {
    it('should normalize in_progress to in-progress', () => {
      expect(normalizeStatusToJson('in_progress')).toBe('in-progress');
    });

    it('should map cancelled to done', () => {
      expect(normalizeStatusToJson('cancelled')).toBe('done');
    });

    it('should map review to in-progress', () => {
      expect(normalizeStatusToJson('review')).toBe('in-progress');
    });

    it('should pass through other statuses', () => {
      expect(normalizeStatusToJson('todo')).toBe('todo');
      expect(normalizeStatusToJson('done')).toBe('done');
      expect(normalizeStatusToJson('blocked')).toBe('blocked');
    });
  });

  describe('isValidTaskStatus', () => {
    it('should validate correct statuses', () => {
      expect(isValidTaskStatus('todo')).toBe(true);
      expect(isValidTaskStatus('in-progress')).toBe(true);
      expect(isValidTaskStatus('done')).toBe(true);
      expect(isValidTaskStatus('blocked')).toBe(true);
    });

    it('should reject invalid statuses', () => {
      expect(isValidTaskStatus('in_progress')).toBe(false); // API format
      expect(isValidTaskStatus('cancelled')).toBe(false);
      expect(isValidTaskStatus('review')).toBe(false);
      expect(isValidTaskStatus('unknown')).toBe(false);
    });
  });
});
