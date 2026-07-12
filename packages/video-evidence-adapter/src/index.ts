export type {
  AdapterOptions,
  AdapterRunReport,
  AdapterStateFile,
  EvidenceMetadata,
  EvidenceUpsertInput,
  EvidenceVerificationStatus,
  PostResult,
  VideoFactEvent,
} from './types.js';

export {
  VIDEO_FACT_ENTITY_TYPE,
  VIDEO_FACT_SOURCE_TYPE,
  buildEntityRef,
  buildIdempotencyKey,
  mapVideoFactEventToEvidence,
  mapVideoFactEventsToEvidence,
} from './mapping.js';

export {
  DEFAULT_STATE_FILENAME,
  entityRefsFromRecords,
  filterNewEvents,
  loadStateFile,
  markKeysProcessed,
  saveStateFile,
} from './dedup.js';

export {
  assertSafePostTarget,
  postEvidenceRecords,
  resolveApiToken,
} from './post.js';

export { parseArgs, runAdapter, loadVideoFactEvents, formatDryRunReport } from './cli.js';

export { shiftEvents } from './fixtures.js';
