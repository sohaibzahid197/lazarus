// Feature: roman-urdu-gaps, Property 1: Filler before a command alias routes like the message without it
// Feature: roman-urdu-gaps, Property 4: Filler before a non-alias never changes routing
//
// Property 1 compares routeCommand(f + " " + a + r) with routeCommand(a + r).
// Property 4 compares routeCommand with the Legacy snapshot (src/legacy/router.legacy.ts).
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { GATEWAY_PBT_OPTIONS } from './gateway.arbitraries.js';
import { routeCommand as routeCommandLegacy } from './legacy/router.legacy.js';
import { ALIAS_TABLE } from './aliases.js';
import { detectLanguage } from './language.js';
import { normalizeMessage } from './normalize.js';
import { FILLER_TOKENS, isC1, isC3 } from './roman-urdu-gaps.predicates.js';
import { routeCommand } from './router.js';
import { aliasArb, caseMutate, markerArb, plainLatinWordArb, punctArb, wsArb } from './router.arbitraries.js';
import { STOP_ALIAS_LIST, stopKeywordCheck, stopPhraseRule, stopWordRule } from './stopAliases.js';

/** A Filler_Token in random case with optional trailing `.,!?:;`. */
const fillerArb: fc.Arbitrary<string> = fc
  .constantFrom(...FILLER_TOKENS)
  .chain((f) => fc.tuple(caseMutate(f), punctArb).map(([w, p]) => w + p));

const FILLER_SET: ReadonlySet<string> = new Set(FILLER_TOKENS);

/** A word that is not a command alias (and not a Filler_Token). */
const nonAliasWordArb: fc.Arbitrary<string> = fc.oneof(
  plainLatinWordArb.filter((w) => !FILLER_SET.has(w)),
  markerArb,
  fc.constantFrom('bukhar', 'mausam', 'بخار', 'موسم', 'weather', 'tell', 'mat', 'bhejo'),
);

const tailArb: fc.Arbitrary<string> = fc
  .array(fc.oneof(nonAliasWordArb, fc.constantFrom('yaad', 'help', 'band', 'stop', 'msg')), {
    maxLength: 5,
  })
  .map((words) => (words.length === 0 ? '' : ` ${words.join(' ')}`));

function expectLegacy(body: string): void {
  fc.pre(!isC3(body));
  expect(routeCommand(body)).toEqual(routeCommandLegacy(body));
}

describe('Property 4: Filler before a non-alias never changes routing', () => {
  /** **Validates: Requirements 3.1, 3.21** */
  it('filler + non-alias word + tail equals Legacy routeCommand', () => {
    fc.assert(
      fc.property(fillerArb, nonAliasWordArb, tailArb, (f, w, tail) => {
        const body = `${f} ${w}${tail}`;
        expect(isC1(body)).toBe(false);
        expectLegacy(body);
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });

  /** **Validates: Requirements 3.2** */
  it('a lone filler equals Legacy routeCommand', () => {
    fc.assert(
      fc.property(fillerArb, fc.constantFrom('', ' ', '  ', '\n'), (f, ws) => {
        const body = ws + f + ws;
        expect(isC1(body)).toBe(false);
        expectLegacy(body);
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });

  /** **Validates: Requirements 3.3** */
  it('two leading fillers equal Legacy routeCommand, whatever follows', () => {
    fc.assert(
      fc.property(fillerArb, fillerArb, tailArb, (f1, f2, tail) => {
        const body = `${f1} ${f2}${tail}`;
        expect(isC1(body)).toBe(false);
        expectLegacy(body);
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });

  it.each([
    'mujhe bukhar hai kya karun',
    'please tell me the weather',
    'mujhe',
    'please!',
    'zara',
    'please mujhe yaad 8pm namaz',
    'please mat bhejo',
    'mujhe mat bhejo',
  ])('example %s is QUESTION with the whole message, as Legacy', (body) => {
    expect(routeCommand(body)).toEqual(routeCommandLegacy(body));
    expect(routeCommand(body)).toMatchObject({ command: 'QUESTION', argument: body });
  });
});

/** A command alias in random case with optional trailing `.,!?:;`. No emoji. */
const aliasTokenArb: fc.Arbitrary<string> = aliasArb.chain((a) =>
  fc.tuple(caseMutate(a), punctArb).map(([w, p]) => w + p),
);
/** A STOP alias (`stop`, `band`, `بند`) in random case with optional trailing `.,!?:;`. */
const stopAliasTokenArb: fc.Arbitrary<string> = fc
  .constantFrom(...STOP_ALIAS_LIST)
  .chain((a) => fc.tuple(caseMutate(a), punctArb).map(([w, p]) => w + p));
/** Tail words that touch other rules: STOP words, phrase words, messaging words, slots, aliases. */
const interestingWordArb: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom('stop', 'STOP!', 'band', 'mat', 'bhejo', 'msg', 'sms', 'مت', 'بھیجو', '3', '۲', '😀'),
  aliasArb,
  fc.constantFrom(...FILLER_TOKENS),
  plainLatinWordArb,
  markerArb,
);
/**
 * A tail after the alias token: empty, or whitespace then random words or
 * arbitrary unicode. It always starts with whitespace, so the alias stays a
 * whole word of its own.
 */
const anyTailArb: fc.Arbitrary<string> = fc.oneof(
  fc.constant(''),
  fc
    .tuple(wsArb, fc.array(interestingWordArb, { minLength: 1, maxLength: 6 }))
    .map(([ws, words]) => ws + words.join(' ')),
  fc.tuple(wsArb, fc.string({ maxLength: 40, unit: 'binary' })).map(([ws, t]) => ws + t),
);
function stopRulesHold(body: string): boolean {
  const text = normalizeMessage(body);
  return stopWordRule(text) || stopPhraseRule(text);
}
describe('Property 1: Filler before a command alias routes like the message without it', () => {
  /** **Validates: Requirements 2.1, 2.2, 2.3, 2.5** */
  it('filler + alias + tail routes like alias + tail, language of the whole message', () => {
    fc.assert(
      fc.property(fillerArb, aliasTokenArb, anyTailArb, (f, a, r) => {
        const body = `${f} ${a}${r}`;
        expect(isC1(body)).toBe(true);
        fc.pre(!stopRulesHold(body));
        const got = routeCommand(body);
        const want = routeCommand(a + r);
        expect({ command: got.command, argument: got.argument, argumentMissing: got.argumentMissing }).toEqual({
          command: want.command,
          argument: want.argument,
          argumentMissing: want.argumentMissing,
        });
        expect(got.language).toBe(detectLanguage(body));
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });
  /** **Validates: Requirements 2.4** */
  it('filler + STOP alias + tail is STOP and stopKeywordCheck is true', () => {
    fc.assert(
      fc.property(fillerArb, stopAliasTokenArb, anyTailArb, (f, a, r) => {
        const body = `${f} ${a}${r}`;
        expect(routeCommand(body).command).toBe('STOP');
        // Filler and alias tokens carry no emoji, so fillerStopRule applies (design.md item 8).
        expect(stopKeywordCheck(body)).toBe(true);
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });
  it.each([
    ['mujhe yaad dilana 8pm namaz', 'REMIND', 'dilana 8pm namaz'],
    ['mujhe madad chahiye', 'HELP', 'chahiye'],
    ['Please, TRANSLATE good morning', 'TRANSLATE', 'good morning'],
    ['zara band karo', 'STOP', 'karo'],
    ['plz cancel 2', 'CANCEL', '2'],
    ['mujhay list', 'LIST', ''],
  ])('example %s routes %s', (body, command, argument) => {
    expect(ALIAS_TABLE.has(body.split(' ')[1]?.replace(/[.,!?:;]+$/, '').toLowerCase() ?? '')).toBe(true);
    expect(routeCommand(body)).toMatchObject({ command, argument, language: detectLanguage(body) });
  });
});
