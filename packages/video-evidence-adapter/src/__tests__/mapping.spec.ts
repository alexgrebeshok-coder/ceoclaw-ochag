import { describe, it, expect } from 'vitest';

import { shiftEvents } from '../fixtures.js';
import {
  buildEntityRef,
  buildIdempotencyKey,
  mapVideoFactEventToEvidence,
  mapVideoFactEventsToEvidence,
  VIDEO_FACT_ENTITY_TYPE,
  VIDEO_FACT_SOURCE_TYPE,
} from '../mapping.js';

describe('mapVideoFactEventToEvidence', () => {
  it('maps work type, machine, period, confidence, clip attachment-ref', () => {
    const event = shiftEvents[0]!;
    const record = mapVideoFactEventToEvidence(event, { projectId: 'p-road-1' });

    expect(record.sourceType).toBe(VIDEO_FACT_SOURCE_TYPE);
    expect(record.entityType).toBe(VIDEO_FACT_ENTITY_TYPE);
    expect(record.sourceRef).toBe('clip-grad-01');
    expect(record.projectId).toBe('p-road-1');
    expect(record.title).toContain('автогрейдер');
    expect(record.title).toContain('планировка грунта');
    expect(record.observedAt).toBe(event.start);
    expect(record.reportedAt).toBe(event.end);
    expect(record.confidence).toBe(0.82);
    expect(record.verificationStatus).toBe('observed');
    expect(record.metadata?.clipId).toBe('clip-grad-01');
    expect(record.metadata?.attachmentRef).toBe('video-fact://clip/clip-grad-01');
    expect(record.metadata?.activity).toBe('планировка_грунта');
    expect(record.metadata?.machineType).toBe('автогрейдер');
  });

  it('builds stable idempotency key from clip_id + start + activity', () => {
    const event = shiftEvents[1]!;
    expect(buildIdempotencyKey(event)).toBe(
      'clip-roll-01|2026-07-09T11:30:00+05:00|уплотнение_грунта'
    );
    expect(buildEntityRef(event)).toContain('clip-roll-01');
  });

  it('maps batch of events', () => {
    const records = mapVideoFactEventsToEvidence(shiftEvents);
    expect(records).toHaveLength(3);
    expect(new Set(records.map((r) => r.entityRef)).size).toBe(3);
  });
});

describe('entityRef и кириллица', () => {
  it('разные русские activity дают разные entityRef', async () => {
    const { buildEntityRef } = await import('../mapping.ts');
    const base = { clip_id: 'c1', start: '2026-07-09T08:00:00+05:00' } as any;
    const a = buildEntityRef({ ...base, activity: 'планировка грейдером' });
    const b = buildEntityRef({ ...base, activity: 'уплотнение катком' });
    expect(a).not.toBe(b);
    expect(a).toContain('планировка');
  });
});
