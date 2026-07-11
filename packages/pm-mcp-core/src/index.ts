/**
 * @ceoclaw/pm-mcp-core — Public exports
 *
 * Shared package for PM tools unification across MCP implementations.
 */

// Types
export type {
  Project,
  Task,
  EVMData,
  EVMetrics,
  EnrichedProject,
  PMStatus,
  ProjectCreateInput,
  TaskCreateInput,
  TaskUpdateInput,
  ProjectStatus,
  TaskStatus,
  TaskPriority,
  Currency,
} from './types.js';

// Contract
export type { StorageAdapter, StorageOptions } from './contract.js';

// Adapters
export { JsonFileAdapter, readJSON, writeJSON } from './json-file-adapter.js';
export type { JsonFileAdapterOptions } from './json-file-adapter.js';

export { CeoclawApiAdapter } from './api-adapter.js';
export type { CeoclawApiAdapterOptions } from './api-adapter.js';

// Factory
export { createStorage } from './factory.js';
export type { PmStorageBackend } from './factory.js';

// Utilities (re-exported for testing / tool wiring)
export { genId } from './ids.js';
export { calculateEVM } from './evm.js';
export {
  normalizeTaskId,
  normalizeStatusToApi,
  normalizeStatusToJson,
  isValidTaskStatus,
} from './normalize.js';
