import { describe, expect, it } from 'vitest';
import { ALIAS_TABLE } from './aliases.js';
import {
  KEYWORD_TRAILING_PUNCTUATION,
  STOP_ALIAS_LIST,
  NON_STOP_KEYWORDS,
  STOP_MARKER,
  stopAliasAsset,
  stopKeywordCheck,
} from './stopAliases.js';

// Validates: Requirements 9.13, 17.7, 18.13

describe('STOP_ALIAS_LIST', () => {
  it('deep-equals the ALIAS_TABLE keys that map to STOP, in table order', () => {
    const expected = [...ALIAS_TABLE.entries()]
      .filter(([, command]) => command === 'STOP')
      .map(([alias]) => alias);
    expect(STOP_ALIAS_LIST).toEqual(expected);
    expect(STOP_ALIAS_LIST).toEqual(['stop', 'band', 'بند']);
  });

  it('is frozen', () => {
    expect(Object.isFrozen(STOP_ALIAS_LIST)).toBe(true);
  });
});

describe('stopAliasAsset', () => {
  it('has the asset shape the Kotlin check reads', () => {
    expect(stopAliasAsset()).toEqual({
      v: 2,
      aliases: ['stop', 'band', 'بند'],
      trailingPunctuation: KEYWORD_TRAILING_PUNCTUATION,
      stopMarker: STOP_MARKER,
      wordRule: { aliases: ['stop'], maxWords: 5, otherKeywords: NON_STOP_KEYWORDS },
    });
    expect(NON_STOP_KEYWORDS).not.toContain('stop');
    expect(NON_STOP_KEYWORDS).toContain('help');
    expect(KEYWORD_TRAILING_PUNCTUATION).toBe('.,!?:;');
    expect(STOP_MARKER).toBe('STOP');
  });

  it('returns a fresh object whose aliases are a copy of the list', () => {
    const a = stopAliasAsset();
    const b = stopAliasAsset();
    expect(a).not.toBe(b);
    expect(a.aliases).not.toBe(STOP_ALIAS_LIST);
  });
});

describe('stopKeywordCheck', () => {
  it.each(['STOP', 'stop!', 'Band.', 'بند', '  STOP please', 'please stop', '!!! stop', 'please stop sending me messages', 'ＳＴＯＰ'])('accepts %j', (body) => {
    expect(stopKeywordCheck(body)).toBe(true);
  });

  it.each(['STOPPED', '', 'darwaza band karo', 'please stop sending me so many messages now', 'help me stop'])('rejects %j', (body) => {
    expect(stopKeywordCheck(body)).toBe(false);
  });
});
