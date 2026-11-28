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
      v: 3,
      aliases: ['stop', 'band', 'بند'],
      trailingPunctuation: KEYWORD_TRAILING_PUNCTUATION,
      stopMarker: STOP_MARKER,
      wordRule: { aliases: ['stop'], maxWords: 5, otherKeywords: NON_STOP_KEYWORDS },
      fillerRule: { fillers: ['mujhe', 'mujhay', 'please', 'plz', 'zara'] },
      phraseRule: {
        phrases: ['mat bhejo', 'mat bhejna', 'mat bhejein', 'mat bhejiye', 'مت بھیجو'],
        messagingWords: ['msg', 'msgs', 'sms', 'message', 'messages', 'text', 'texts', 'میسج', 'پیغام'],
      },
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
    expect(a.fillerRule.fillers).not.toBe(b.fillerRule.fillers);
    expect(a.phraseRule.phrases).not.toBe(b.phraseRule.phrases);
    expect(a.phraseRule.messagingWords).not.toBe(b.phraseRule.messagingWords);
  });
});

describe('stopKeywordCheck', () => {
  // roman-urdu-gaps 2.4: a Filler_Token before a STOP alias is STOP at any length,
  // so "please stop sending me so many messages now" moved from rejects to accepts.
  it.each(['STOP', 'stop!', 'Band.', 'بند', '  STOP please', 'please stop', '!!! stop', 'please stop sending me messages', 'please stop sending me so many messages now', 'ＳＴＯＰ'])('accepts %j', (body) => {
    expect(stopKeywordCheck(body)).toBe(true);
  });

  it.each(['STOPPED', '', 'darwaza band karo', 'kindly stop sending me so many messages now', 'help me stop'])('rejects %j', (body) => {
    expect(stopKeywordCheck(body)).toBe(false);
  });
});
