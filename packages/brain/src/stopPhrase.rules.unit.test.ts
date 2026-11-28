import { describe, expect, it } from 'vitest';
import {
  MESSAGING_WORDS,
  STOP_PHRASES,
  STOP_PHRASE_MAX_WORDS,
  STOP_WORD_MAX_WORDS,
  fillerStopRule,
  stopKeywordCheck,
  stopPhraseRule,
} from './stopAliases.js';

// Feature: roman-urdu-gaps, task 5.1
// Validates: Requirements 2.4, 2.11, 3.11, 3.12, 3.13, 3.20, 3.21, 3.22

describe('STOP phrase constants', () => {
  it('are frozen and single-spaced, each phrase has 2 or more words', () => {
    expect(Object.isFrozen(STOP_PHRASES)).toBe(true);
    expect(Object.isFrozen(MESSAGING_WORDS)).toBe(true);
    expect(STOP_PHRASE_MAX_WORDS).toBe(STOP_WORD_MAX_WORDS);
    for (const p of STOP_PHRASES) expect(p.split(' ').length).toBeGreaterThanOrEqual(2);
  });
});

describe('stopPhraseRule', () => {
  it.each([
    'mujhe msg mat bhejo',
    'sms mat bhejiye',
    'mat bhejo',
    'Mat bhejein!',
    'مت بھیجو 🙏',
    'MSG MAT BHEJNA.',
    'please text mat bhejo',
    'mujhe yaad msg mat bhejo',
    'میسج مت بھیجو',
  ])('is true for %j', (body) => {
    expect(stopPhraseRule(body)).toBe(true);
    expect(stopKeywordCheck(body)).toBe(true);
  });

  it.each([
    '',
    'paise mat bhejo?',
    'pin mat bhejo',
    'please mat bhejo',
    'mujhe mat bhejo',
    'mujhe yaad mat bhejo',
    'yaad mat bhejo',
    'yaad msg mat bhejo',
    'bhai mujhe kal tak paise mat bhejo please',
    'bhejo mat',
    'msg bhejo mat',
    'matbhejo',
    'msg mat kal bhejo',
  ])('is false for %j', (body) => {
    expect(stopPhraseRule(body)).toBe(false);
  });
});

describe('fillerStopRule', () => {
  it.each(['zara band karo', 'please band karo', 'Please, BAND!', 'plz stop', 'mujhe بند'])('is true for %j', (body) => {
    expect(fillerStopRule(body)).toBe(true);
    expect(stopKeywordCheck(body)).toBe(true);
  });

  it.each(['', 'zara', 'please mujhe band karo', 'zara help', 'zara band😀 karo', 'band karo', 'mujhe bandh'])(
    'is false for %j',
    (body) => {
      expect(fillerStopRule(body)).toBe(false);
    },
  );
});

describe('stopKeywordCheck keeps the cases that are not STOP', () => {
  it.each(['paise mat bhejo?', 'pin mat bhejo', 'please mat bhejo', 'dukaan kab band hoti hai', 'mujhe yaad mat bhejo'])(
    'rejects %j',
    (body) => {
      expect(stopKeywordCheck(body)).toBe(false);
    },
  );
});
