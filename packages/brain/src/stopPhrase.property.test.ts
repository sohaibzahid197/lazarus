// Feature: roman-urdu-gaps, Property 3: Short Stop_Phrase opt-outs are STOP
// Feature: roman-urdu-gaps, Property 6: STOP phrases never fire on long messages
// Feature: roman-urdu-gaps, Property 7: Phrase without a Messaging_Word, and not phrase-only, is never STOP by the phrase rule
//
// Property 3 asserts routeCommand STOP and stopKeywordCheck true on C3 bodies,
// including ones that also match C1 (STOP wins). Properties 6 and 7 compare
// routeCommand with the Legacy snapshot and assert `stopPhraseRule` directly.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { GATEWAY_PBT_OPTIONS } from './gateway.arbitraries.js';
import { routeCommand as routeCommandLegacy } from './legacy/router.legacy.js';
import {
  FILLER_TOKENS,
  MESSAGING_WORDS,
  STOP_PHRASES,
  isC1,
  isC3,
} from './roman-urdu-gaps.predicates.js';
import { routeCommand } from './router.js';
import { NON_STOP_KEYWORDS, stopKeywordCheck, stopPhraseRule } from './stopAliases.js';
import { caseMutate, markerArb, plainLatinWordArb } from './router.arbitraries.js';

const PHRASE_WORDS: ReadonlySet<string> = new Set(STOP_PHRASES.flatMap((p) => p.split(' ')));
const MESSAGING_SET: ReadonlySet<string> = new Set(MESSAGING_WORDS);

const otherWordArb: fc.Arbitrary<string> = fc.oneof(
  plainLatinWordArb.filter((w) => !MESSAGING_SET.has(w) && !PHRASE_WORDS.has(w)),
  markerArb,
  fc.constantFrom(...FILLER_TOKENS, 'paise', 'pin', 'bhai', 'kal', 'tak', 'پیسے'),
);

const tailEdgeArb = fc.constantFrom('', '!', '?', '.', '🙏', ',');
const decorate = (word: string): fc.Arbitrary<string> =>
  fc.tuple(caseMutate(word), tailEdgeArb).map(([w, t]) => w + t);
const decorateAll = (words: readonly string[]): fc.Arbitrary<string> =>
  fc.tuple(...words.map(decorate)).map((ws) => ws.join(' '));

const phraseArb: fc.Arbitrary<string[]> = fc.constantFrom(...STOP_PHRASES).map((p) => p.split(' '));

/** Insert `phrase` into `others` at a position chosen by `pick`. */
function insertAt(others: readonly string[], phrase: readonly string[], pick: number): string[] {
  const at = pick % (others.length + 1);
  return [...others.slice(0, at), ...phrase, ...others.slice(at)];
}

/** 6 to 12 words with a Stop_Phrase and any mix of Messaging_Words and other words. */
const longArb = fc
  .tuple(
    phraseArb,
    fc.array(fc.oneof(otherWordArb, fc.constantFrom(...MESSAGING_WORDS)), { minLength: 4, maxLength: 10 }),
    fc.nat(),
  )
  .map(([phrase, others, pick]) => insertAt(others, phrase, pick))
  .filter((words) => words.length >= 6 && words.length <= 12)
  .chain(decorateAll);

/** 1 to 5 words: a Stop_Phrase plus 1 to 3 non-messaging words, so never phrase-only. */
const shortArb = fc
  .tuple(phraseArb, fc.array(otherWordArb, { minLength: 1, maxLength: 3 }), fc.nat())
  .map(([phrase, others, pick]) => insertAt(others, phrase, pick))
  .filter((words) => words.length <= 5)
  .chain(decorateAll);

/** `mat` and a verb that are not consecutive or not a Stop_Phrase, plus optional Messaging_Words. */
const fragmentArb = fc.oneof(
  fc.constant(['bhejo', 'mat']),
  fc.constant(['matbhejo']),
  fc.constant(['mat', 'bhej']),
  fc.constant(['mat', 'bheja']),
  fc.constant(['بھیجو', 'مت']),
  otherWordArb.map((w) => ['mat', w, 'bhejo']),
);
const bodyArb = fc
  .tuple(
    fragmentArb,
    fc.array(fc.oneof(otherWordArb, fc.constantFrom(...MESSAGING_WORDS)), { maxLength: 3 }),
    fc.nat(),
  )
  .map(([fragment, others, pick]) => insertAt(others, fragment, pick))
  .filter((words) => words.length <= 5)
  .chain(decorateAll);

// --- Property 3 generators ---------------------------------------------------
const leadEdgeArb = fc.constantFrom('', '"', '(', '*', '🙏', '¡');
const tailEdgeP3Arb = fc.constantFrom('', '!', '?', '.', ',', '🙏', '❤️', ')', '...');
/** Any case, with punctuation or emoji at either edge (wordCore strips both). */
const edged = (word: string): fc.Arbitrary<string> =>
  fc.tuple(leadEdgeArb, caseMutate(word), tailEdgeP3Arb).map(([l, w, t]) => l + w + t);
/** Any case, trailing `.,!?` or emoji only: the edges the router's first-word rule strips, so C1 holds. */
const routerTailEdgeArb = fc.constantFrom('', '!', '?', '.', ',', '...', '🙏', '❤️');
const tailEdged = (word: string): fc.Arbitrary<string> =>
  fc.tuple(caseMutate(word), routerTailEdgeArb).map(([w, t]) => w + t);
const edgedAll = (words: readonly string[]): fc.Arbitrary<string> =>
  fc.tuple(...words.map(edged)).map((ws) => ws.join(' '));
const messagingArb = fc.constantFrom(...MESSAGING_WORDS);

/** Stop_Phrase-only: just the phrase words, edges allowed. */
const phraseOnlyArb = phraseArb.chain(edgedAll);

/** Stop_Phrase plus 1 to 3 Messaging_Words and up to 2 other words, 1 to 5 words total. */
const withMessagingArb = fc
  .tuple(
    phraseArb,
    fc.array(messagingArb, { minLength: 1, maxLength: 3 }),
    fc.array(otherWordArb, { maxLength: 2 }),
    fc.nat(),
    fc.nat(),
  )
  .map(([phrase, msgs, others, pickA, pickB]) => {
    const mixed = insertAt(msgs, others, pickA);
    return insertAt(mixed, phrase, pickB);
  })
  .filter((words) => words.length <= 5)
  .chain(edgedAll);

/** Single-word, non-STOP command aliases that can follow a Filler_Token (C1). */
const nonStopAliasArb = fc.constantFrom(...NON_STOP_KEYWORDS.filter((a) => !/\s/.test(a)));

/** C1 and C3 at once: Filler_Token, non-STOP alias, then a Messaging_Word and a Stop_Phrase. */
const c1OverlapArb = fc
  .tuple(fc.constantFrom(...FILLER_TOKENS), nonStopAliasArb, messagingArb, phraseArb, fc.boolean())
  .chain(([filler, alias, msg, phrase, msgFirst]) => {
    const tail = msgFirst ? [msg, ...phrase] : [...phrase, msg];
    return fc
      .tuple(tailEdged(filler), tailEdged(alias), edgedAll(tail))
      .map(([f, a, t]) => `${f} ${a} ${t}`);
  });

/** **Validates: Requirements 2.11, 2.13** */
function expectStop(body: string): void {
  expect(isC3(body)).toBe(true);
  expect(routeCommand(body).command).toBe('STOP');
  expect(stopKeywordCheck(body)).toBe(true);
}

describe('Property 3: Short Stop_Phrase opt-outs are STOP', () => {
  /** **Validates: Requirements 2.11, 2.13** */
  it('Stop_Phrase-only bodies are STOP', () => {
    fc.assert(fc.property(phraseOnlyArb, expectStop), GATEWAY_PBT_OPTIONS);
  });

  /** **Validates: Requirements 2.11, 2.13** */
  it('1 to 5 word bodies with a Stop_Phrase and a Messaging_Word are STOP', () => {
    fc.assert(fc.property(withMessagingArb, expectStop), GATEWAY_PBT_OPTIONS);
  });

  /** **Validates: Requirements 2.11, 2.13** */
  it('STOP wins over the filler rule when the body also matches C1', () => {
    fc.assert(
      fc.property(c1OverlapArb, (body) => {
        expect(isC1(body)).toBe(true);
        expectStop(body);
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });

  it.each(['mujhe msg mat bhejo', 'Mat bhejein!', 'مت بھیجو 🙏', 'mujhe yaad msg mat bhejo', 'SMS mat bhejna.'])(
    'example %s is STOP',
    (body) => {
      expectStop(body);
    },
  );
});

function expectLegacy(body: string): void {
  fc.pre(!isC1(body) && !isC3(body));
  expect(routeCommand(body)).toEqual(routeCommandLegacy(body));
}

describe('Property 6: STOP phrases never fire on long messages', () => {
  /** **Validates: Requirements 3.11** */
  it('6 to 12 word bodies with Stop_Phrases and Messaging_Words equal Legacy', () => {
    fc.assert(fc.property(longArb, expectLegacy), GATEWAY_PBT_OPTIONS);
  });

  /** **Validates: Requirements 3.11** */
  it('stopPhraseRule is false on 6 to 12 word bodies with Stop_Phrases and Messaging_Words', () => {
    fc.assert(
      fc.property(longArb, (body) => {
        expect(stopPhraseRule(body)).toBe(false);
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });

  it('example: "bhai mujhe kal tak paise mat bhejo please" stays QUESTION', () => {
    const body = 'bhai mujhe kal tak paise mat bhejo please';
    expect(routeCommand(body)).toEqual(routeCommandLegacy(body));
    expect(routeCommand(body).command).toBe('QUESTION');
    expect(stopPhraseRule(body)).toBe(false);
  });
});

describe('Property 7: Phrase without a Messaging_Word, not phrase-only, keeps routing', () => {
  /** **Validates: Requirements 3.20, 3.21, 3.22** */
  it('1 to 5 word bodies with a Stop_Phrase, no Messaging_Word, not phrase-only equal Legacy', () => {
    fc.assert(fc.property(shortArb, expectLegacy), GATEWAY_PBT_OPTIONS);
  });

  /** **Validates: Requirements 3.20, 3.21, 3.22** */
  it('stopPhraseRule is false on 1 to 5 word bodies with a Stop_Phrase, no Messaging_Word, not phrase-only', () => {
    fc.assert(
      fc.property(shortArb, (body) => {
        expect(stopPhraseRule(body)).toBe(false);
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });

  /** **Validates: Requirements 3.12** */
  it('non-consecutive and non-phrase forms equal Legacy', () => {
    fc.assert(fc.property(bodyArb, expectLegacy), GATEWAY_PBT_OPTIONS);
  });

  /** **Validates: Requirements 3.12** */
  it('stopPhraseRule is false on non-consecutive and non-phrase forms', () => {
    fc.assert(
      fc.property(bodyArb, (body) => {
        expect(stopPhraseRule(body)).toBe(false);
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });

  it.each(['paise mat bhejo?', 'pin mat bhejo', 'please mat bhejo', 'bhejo mat', 'matbhejo', 'msg bhejo mat'])(
    'example %s stays QUESTION, as Legacy',
    (body) => {
      expect(routeCommand(body)).toEqual(routeCommandLegacy(body));
      expect(routeCommand(body).command).toBe('QUESTION');
      expect(stopPhraseRule(body)).toBe(false);
    },
  );
});
