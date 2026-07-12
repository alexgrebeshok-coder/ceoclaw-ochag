// CEOClaw ID Doc Draft — video-fact shift events → draft КС-6а lines (human-gated, never auto-volume)
export type {
  VideoFactEvent,
  PlanTask,
  EstimatePosition,
  EquipmentBlock,
  ActivityBlock,
  ShiftDraft,
  VolumeSource,
  Ks6aRow,
  EstimateMap
} from './types.js';

export { buildShiftDraft } from './shift-draft.js';
export { buildKs6aRows, assertKs6aInvariants, isFullyHumanGated } from './ks6a-draft.js';
export { lookupCandidates, allPositions } from './mapping.js';
export { renderKs6aMarkdown, renderShiftDraftMarkdown } from './render.js';
export { renderKs6aXlsx } from './render-xlsx.js';
export type { Ks6aXlsxOptions } from './render-xlsx.js';

export { shiftEvents, planTasks, sampleEstimates } from './fixtures.js';
