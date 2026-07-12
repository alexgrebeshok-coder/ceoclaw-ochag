import { describe, it, expect } from 'vitest';
import { buildShiftDraft } from '../shift-draft.js';
import { buildKs6aRows } from '../ks6a-draft.js';
import { renderKs6aMarkdown, renderShiftDraftMarkdown } from '../render.js';
import { shiftEvents, planTasks } from '../fixtures.js';

describe('renderKs6aMarkdown', () => {
  it('contains header with Код and Объём columns', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const md = renderKs6aMarkdown(rows);

    expect(md).toContain('Код');
    expect(md).toContain('Объём');
  });

  it('contains separator row starting with |---', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const md = renderKs6aMarkdown(rows);

    expect(md).toContain('|---');
  });

  it('contains at least one data row', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const md = renderKs6aMarkdown(rows);

    const lines = md.split('\n');
    const dataRows = lines.filter(l => l.match(/^\|\s*\d+\s*\|/));
    expect(dataRows.length).toBeGreaterThan(0);
  });

  it('null volume renders as —', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const md = renderKs6aMarkdown(rows);

    // Should contain — for null volumes (default case)
    expect(md).toContain('—');
  });

  it('contains trailing disclaimer word Черновик or видео', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const md = renderKs6aMarkdown(rows);

    const hasDisclaimer = md.includes('Черновик') || md.includes('видео');
    expect(hasDisclaimer).toBe(true);
  });
});

describe('renderShiftDraftMarkdown', () => {
  it('contains shift date 2026-07-09', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const md = renderShiftDraftMarkdown(draft);

    expect(md).toContain('2026-07-09');
  });

  it('contains machine автогрейдер', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const md = renderShiftDraftMarkdown(draft);

    expect(md).toContain('автогрейдер');
  });

  it('contains disclaimer substring видео', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const md = renderShiftDraftMarkdown(draft);

    expect(md).toContain('видео');
  });
});
