import { describe, it, expect } from 'vitest';

import { extractStation } from '../vocabulary.js';

describe('extractStation', () => {
  it('parses digit PK', () => {
    expect(extractStation('на ПК 12+50 работали')).toBe('ПК 12+50');
  });

  it('parses Russian word PK', () => {
    expect(extractStation('пикете одиннадцать плюс двадцать')).toBe('ПК 11+20');
  });
});
