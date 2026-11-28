import { describe, expect, it } from 'vitest';
import { ALIAS_TABLE, FILLER_TOKENS } from './aliases.js';

// Feature: roman-urdu-gaps
// Validates: Requirements 2.3

describe('FILLER_TOKENS', () => {
  it('lists exactly the five Filler_Tokens', () => {
    expect(FILLER_TOKENS).toEqual(['mujhe', 'mujhay', 'please', 'plz', 'zara']);
  });

  it('is frozen', () => {
    expect(Object.isFrozen(FILLER_TOKENS)).toBe(true);
  });

  it('has no Filler_Token that is an ALIAS_TABLE key', () => {
    for (const filler of FILLER_TOKENS) {
      expect(ALIAS_TABLE.has(filler)).toBe(false);
    }
  });

  it('stores every Filler_Token lowercase and trimmed', () => {
    for (const filler of FILLER_TOKENS) {
      expect(filler).toBe(filler.trim().toLowerCase());
    }
  });
});
