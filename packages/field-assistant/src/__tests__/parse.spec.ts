import { describe, it, expect } from 'vitest';

import { foremanFixtures } from '../fixtures.js';
import {
  FIELD_VOICE_ENTITY_TYPE,
  FIELD_VOICE_SOURCE_TYPE,
  mapFieldReportToEvidence,
} from '../evidence.js';
import { formatInboxBlock } from '../inbox.js';
import { parseFieldReport } from '../parse.js';

describe('parseFieldReport — foreman fixtures', () => {
  for (const fixture of foremanFixtures) {
    it(`parses: ${fixture.id}`, () => {
      const report = parseFieldReport(fixture.text, { fallbackDate: '2026-07-12' });

      expect(report.source).toBe('field-voice');
      expect(report.station).toBe(fixture.expect.station);
      expect(report.workType.activity).toBe(fixture.expect.activity);
      expect(report.workType.machineType).toBe(fixture.expect.machineType);
      expect(report.workType.candidateCodes).toEqual(fixture.expect.candidateCodes);
      expect(report.workType.status).toBe(fixture.expect.workStatus);

      const types = report.equipment.map((e) => e.machineType);
      for (const t of fixture.expect.equipmentTypes) {
        expect(types).toContain(t);
      }

      if (fixture.expect.remarks) {
        for (const remark of fixture.expect.remarks) {
          expect(report.remarks.join(' ').toLowerCase()).toContain(remark.toLowerCase());
        }
      }

      if (fixture.expect.volumeUnknown) {
        expect(report.volume.status).toBe('unknown');
      }
    });
  }

  it('fixture pk11: грейдер один + катка два прохода', () => {
    const report = parseFieldReport(foremanFixtures[0]!.text);
    const grader = report.equipment.find((e) => e.machineType === 'автогрейдер');
    const roller = report.equipment.find((e) => e.machineType === 'каток');
    expect(grader?.count).toBe(1);
    expect(roller?.detail).toContain('проход');
  });
});

describe('mapFieldReportToEvidence — dry-run contract', () => {
  it('produces valid evidence record with field_voice sourceType', () => {
    const report = parseFieldReport(foremanFixtures[0]!.text);
    const record = mapFieldReportToEvidence(report, {
      projectId: 'p-road-1',
      observedAt: '2026-07-12T10:00:00+05:00',
    });

    expect(record.sourceType).toBe(FIELD_VOICE_SOURCE_TYPE);
    expect(record.entityType).toBe(FIELD_VOICE_ENTITY_TYPE);
    expect(record.projectId).toBe('p-road-1');
    expect(record.verificationStatus).toBe('reported');
    expect(record.metadata?.humanGate).toBe(true);
    expect(record.metadata?.activity).toBe('планировка_грунта');
    expect(record.metadata?.candidateCodes).toContain('E-ZP-01');
    expect(record.entityRef.length).toBeGreaterThan(0);
    expect(record.entityRef.length).toBeLessThanOrEqual(240);
  });

  it('honest unknown for unrecognized work', () => {
    const report = parseFieldReport(foremanFixtures[3]!.text);
    const record = mapFieldReportToEvidence(report);

    expect(report.workType.status).toBe('unknown');
    expect(report.workType.activity).toBeNull();
    expect(record.metadata?.workStatus).toBe('unknown');
    expect(record.metadata?.candidateCodes).toBeNull();
  });
});

describe('inbox markdown', () => {
  it('includes human-gate disclaimer and raw text', () => {
    const report = parseFieldReport(foremanFixtures[0]!.text);
    const md = formatInboxBlock(report, { timestamp: '2026-07-12T10:00:00.000Z' });

    expect(md).toContain('human-gate');
    expect(md).toContain('ПК 11+20');
    expect(md).toContain('планировка');
    // samemind memory_write_inbox envelope (~/gbrain/inbox/index.md)
    expect(md).toMatch(/^## 2026-07-12T10:00:00.000Z · field-assistant$/m);
    expect(md).toContain('target: new');
    expect(md).toContain('visibility: internal');
  });
});
