import { describe, it, expect } from 'vitest';
import { buildShiftDraft } from '../shift-draft.js';
import { shiftEvents, planTasks } from '../fixtures.js';

describe('buildShiftDraft', () => {
  it('builds shift draft with correct period and counts', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    expect(draft.period.date).toBe('2026-07-09');
    expect(draft.period.start).toBe('2026-07-09T08:00:00+05:00');
    expect(draft.period.end).toBe('2026-07-09T15:00:00+05:00');
    expect(draft.events_count).toBe(5);
  });

  it('groups equipment by machine_type with correct durations', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const grader = draft.equipment.find(e => e.machine_type === 'автогрейдер');
    expect(grader).toBeDefined();
    expect(grader!.total_duration_h).toBeCloseTo(3.2, 1);

    const dump = draft.equipment.find(e => e.machine_type === 'самосвал');
    expect(dump).toBeDefined();
    expect(dump!.total_duration_h).toBeCloseTo(0.8, 1);
    expect(dump!.clip_ids.length).toBe(2);

    const roller = draft.equipment.find(e => e.machine_type === 'каток');
    expect(roller).toBeDefined();
    expect(roller!.total_duration_h).toBeCloseTo(2.1, 1);

    const paver = draft.equipment.find(e => e.machine_type === 'асфальтоукладчик');
    expect(paver).toBeDefined();
    expect(paver!.total_duration_h).toBeCloseTo(1.0, 1);
  });

  it('groups activities with correct candidates', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);

    const planning = draft.activities.find(a => a.activity === 'планировка_грунта' && a.machine_type === 'автогрейдер');
    expect(planning).toBeDefined();
    expect(planning!.candidates.length).toBe(2);
    expect(planning!.candidates.map(c => c.code)).toContain('E-ZP-01');
    expect(planning!.candidates.map(c => c.code)).toContain('E-ZP-02');

    const paving = draft.activities.find(a => a.activity === 'укладка_асфальта' && a.machine_type === 'асфальтоукладчик');
    expect(paving).toBeDefined();
    expect(paving!.candidates.length).toBe(2);

    const dumping = draft.activities.find(a => a.activity === 'разгрузка_материала' && a.machine_type === 'самосвал');
    expect(dumping).toBeDefined();
    expect(dumping!.candidates.length).toBe(1);
    expect(dumping!.candidates[0].code).toBe('E-PV-03');
  });

  it('resolves plan_task with deterministic tie-break', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);

    // Task counts: t-earthworks=2 (grader+roller), t-base=2 (dump1+dump2), t-paving=1
    // Tie between t-earthworks and t-base (both 2)
    // Tie-break: first appearance in event order -> grader has t-earthworks at position 0
    expect(draft.plan_task).toBeDefined();
    expect(draft.plan_task!.id).toBe('t-earthworks');
  });

  it('includes disclaimer and source', () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    expect(draft.disclaimer).toBeTruthy();
    expect(draft.disclaimer.length).toBeGreaterThan(0);
    expect(draft.source).toBe('video-fact');
  });

  it('handles empty events gracefully', () => {
    const draft = buildShiftDraft([], planTasks);
    expect(draft.events_count).toBe(0);
    expect(draft.equipment.length).toBe(0);
    expect(draft.activities.length).toBe(0);
    expect(draft.period.date).toBe('1970-01-01');
  });
});
