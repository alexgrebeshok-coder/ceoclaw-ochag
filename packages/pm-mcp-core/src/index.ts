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

export { DualAdapter } from './dual-adapter.js';
export type { DualAdapterOptions } from './dual-adapter.js';

export { createReportEntry } from './dual-report.js';
export type { DualReportEntry, DualReportKind, DualReportCallback } from './dual-report.js';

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

// Consolidated MCP implementations (thin-wrapper sources)
export {
  handleStandaloneToolCall,
  STANDALONE_PM_TOOL_NAMES,
} from './standalone-handlers.js';
export type { StandalonePmToolName } from './standalone-handlers.js';

export {
  inProcessCeoclawTools,
  handleInProcessToolCall,
  resetInProcessPmStore,
} from './inprocess-handlers.js';
export type {
  InProcessProject,
  InProcessTask,
  InProcessEvmData,
  InProcessMcpTool,
} from './inprocess-handlers.js';

export {
  BIDI_PM_TOOLS,
  handleBidiPmToolCall,
  isBidiPmTool,
  loadBidiPmState,
  saveBidiPmState,
  buildBidiEvm,
  enrichBidiProject,
  filterBidiProjectsByContext,
} from './bidi-pm.js';
export type { BidiPmTool, BidiPmProject, BidiPmTask } from './bidi-pm.js';
