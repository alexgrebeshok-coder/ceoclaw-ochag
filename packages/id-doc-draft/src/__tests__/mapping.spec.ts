import { describe, it, expect } from 'vitest';
import { lookupCandidates, allPositions } from '../mapping.js';

describe('mapping', () => {
  it('lookupCandidates returns correct candidates for планировка_грунта + автогрейдер', () => {
    const result = lookupCandidates('планировка_грунта', 'автогрейдер');
    expect(result.length).toBe(2);
    const codes = result.map(r => r.code);
    expect(codes).toContain('E-ZP-01');
    expect(codes).toContain('E-ZP-02');

    for (const c of result) {
      expect(c.code).toBeTruthy();
      expect(c.name).toBeTruthy();
      expect(c.unit).toBeTruthy();
    }
  });

  it('lookupCandidates returns 2 candidates for укладка_асфальта + асфальтоукладчик', () => {
    const result = lookupCandidates('укладка_асфальта', 'асфальтоукладчик');
    expect(result.length).toBe(2);
    const codes = result.map(r => r.code);
    expect(codes).toContain('E-PV-01');
    expect(codes).toContain('E-PV-02');
  });

  it('lookupCandidates returns empty array for unknown activity (no throw)', () => {
    const result = lookupCandidates('unknown_activity', 'автогрейдер');
    expect(result).toEqual([]);
  });

  it('lookupCandidates is case/space insensitive', () => {
    const result = lookupCandidates(' ПЛАНИРОВКА_ГРУНТА ', 'Автогрейдер');
    expect(result.length).toBe(2);
    const codes = result.map(r => r.code);
    expect(codes).toContain('E-ZP-01');
    expect(codes).toContain('E-ZP-02');
  });

  it('allPositions returns 8 unique positions', () => {
    const result = allPositions();
    expect(result.length).toBe(8);

    const codes = result.map(r => r.code);
    const uniqueCodes = new Set(codes);
    expect(uniqueCodes.size).toBe(8); // all codes unique
  });
});
