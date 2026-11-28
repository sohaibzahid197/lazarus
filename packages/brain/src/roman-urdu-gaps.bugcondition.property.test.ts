// Feature: roman-urdu-gaps, Property 1: Bug Condition
//
// Exploration properties for C1 (leading Filler_Token before a command alias),
// C2 (Day_Only reminder) and C3 (short Stop_Phrase opt-out). They encode the
// expected behavior, so they fail on the unfixed code and pass after task 7.
// `stopPhraseRule` does not exist yet, so the Stop_Phrase rule is a local
// predicate here, written from bugfix.md and design.md ("Bug Condition").
//
// **Validates: Requirements 1.1, 1.3, 1.4, 1.5, 2.1, 2.3, 2.5, 2.6, 2.9, 2.11**
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { detectLanguage } from './language.js';
import { normalizeMessage } from './normalize.js';
import { parseReminder } from './reminder.parse.js';
import type { DayWord } from './reminder.types.js';
import { routeCommand } from './router.js';
import { NON_STOP_KEYWORDS, stopWordRule, wordCore } from './stopAliases.js';
import { GATEWAY_PBT_OPTIONS } from './gateway.arbitraries.js';
import { REMINDER_PBT_OPTIONS } from './reminder.arbitraries.js';
import { aliasArb, caseMutate, plainLatinWordArb, punctArb } from './router.arbitraries.js';

const FILLER_TOKENS: readonly string[] = ['mujhe', 'mujhay', 'please', 'plz', 'zara'];
const STOP_PHRASES: readonly string[] = ['mat bhejo', 'mat bhejna', 'mat bhejein', 'mat bhejiye', 'مت بھیجو'];
const MESSAGING_WORDS: readonly string[] = [
  'msg', 'msgs', 'sms', 'message', 'messages', 'text', 'texts', 'میسج', 'پیغام',
];
const STOP_PHRASE_MAX_WORDS = 5;
const NON_STOP_SET: ReadonlySet<string> = new Set(NON_STOP_KEYWORDS);
const MESSAGING_SET: ReadonlySet<string> = new Set(MESSAGING_WORDS);
const PHRASE_WORDS: ReadonlySet<string> = new Set(STOP_PHRASES.flatMap((p) => p.split(' ')));

/** Local model of the Stop_Phrase rule (bugfix.md 2.11, design.md isC3). */
function localStopPhraseRule(body: string): boolean {
  const trimmed = body.trim();
  if (trimmed === '') return false;
  const words = trimmed.split(/\s+/);
  if (words.length > STOP_PHRASE_MAX_WORDS) return false;
  if (NON_STOP_SET.has(wordCore(words[0] ?? ''))) return false;
  const cores = words.map(wordCore);
  const nonEmpty = cores.filter((c) => c !== '');
  return STOP_PHRASES.some((phrase) => {
    const parts = phrase.split(' ');
    const found = cores.some((_, i) => parts.every((p, k) => cores[i + k] === p));
    if (!found) return false;
    const phraseOnly = nonEmpty.length === parts.length && parts.every((p, k) => nonEmpty[k] === p);
    return phraseOnly || cores.some((c) => MESSAGING_SET.has(c));
  });
}

/** Lowercase Latin word that is not an alias, marker, Filler_Token, Messaging_Word or Stop_Phrase word. */
const safeWordArb: fc.Arbitrary<string> = plainLatinWordArb.filter(
  (w) => !FILLER_TOKENS.includes(w) && !MESSAGING_SET.has(w) && !PHRASE_WORDS.has(w),
);

/** A Latin word in random case; Urdu script is returned unchanged. */
const anyCase = (word: string): fc.Arbitrary<string> => caseMutate(word);

describe('C1: Filler_Token before a command alias routes like the message without it', () => {
  const fillerArb = fc
    .constantFrom(...FILLER_TOKENS)
    .chain((f) => fc.tuple(anyCase(f), punctArb).map(([w, p]) => w + p));
  const tailArb = fc
    .array(safeWordArb, { maxLength: 4 })
    .map((words) => (words.length === 0 ? '' : ` ${words.join(' ')}`));

  it('same command, argument and argumentMissing; language from the whole message', () => {
    fc.assert(
      fc.property(fillerArb, aliasArb, tailArb, (f, a, r) => {
        const message = `${f} ${a}${r}`;
        const text = normalizeMessage(message);
        fc.pre(!stopWordRule(text) && !localStopPhraseRule(text));
        const routed = routeCommand(message);
        const expected = routeCommand(a + r);
        expect(routed.command).toBe(expected.command);
        expect(routed.argument).toBe(expected.argument);
        expect(routed.argumentMissing).toBe(expected.argumentMissing);
        expect(routed.language).toBe(detectLanguage(message));
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });
});

describe('C2: Day_Only reminder parses as clock 09:00 on the chosen day', () => {
  const DAY_ONLY_WORDS: readonly (readonly [string, DayWord])[] = [
    ['kal', 'tomorrow'],
    ['کل', 'tomorrow'],
    ['tomorrow', 'tomorrow'],
    ['parson', 'dayAfter'],
    ['parso', 'dayAfter'],
    ['parsoon', 'dayAfter'],
    ['parsun', 'dayAfter'],
    ['پرسوں', 'dayAfter'],
  ];
  /** First text tokens the parser must not read as time, period, filler, day or relative start. */
  const NOT_FIRST: ReadonlySet<string> = new Set([
    'in', 'at', 'ko', 'baje', 'bajay', 'bajey', 'oclock', 'am', 'pm',
    'morning', 'subah', 'evening', 'shaam', 'night', 'raat',
    'today', 'aaj', 'tomorrow', 'kal', 'parson', 'parso', 'parsoon', 'parsun',
  ]);
  const dayArb = fc
    .constantFrom(...DAY_ONLY_WORDS)
    .chain(([w, day]) => anyCase(w).map((spelled) => ({ spelled, day })));
  const fillerArb = fc.constantFrom('', 'ko', 'at', 'کو').chain((f) => anyCase(f));
  const firstArb = fc.oneof(
    safeWordArb.filter((w) => !NOT_FIRST.has(w)),
    fc.constantFrom('ڈاکٹر', 'دوائی', 'namaz', 'doctor'),
  );
  const textArb = fc
    .tuple(firstArb, fc.array(safeWordArb, { maxLength: 3 }))
    .map(([first, more]) => [first, ...more].join(' '));

  it('returns { kind: clock, day, period: null, hour: 9, minute: 0 } with the text', () => {
    fc.assert(
      fc.property(dayArb, fillerArb, textArb, ({ spelled, day }, filler, text) => {
        const argument = filler === '' ? `${spelled} ${text}` : `${spelled} ${filler} ${text}`;
        expect(parseReminder(argument)).toEqual({
          ok: true,
          expr: { kind: 'clock', day, period: null, hour: 9, minute: 0 },
          text,
        });
      }),
      REMINDER_PBT_OPTIONS,
    );
  });
});

describe('C3: short Stop_Phrase opt-outs are STOP', () => {
  const leadEdgeArb = fc.constantFrom('', '"', '(', '¡', '*');
  const tailEdgeArb = fc.constantFrom('', '!', '?', '.', '...', '🙏', '!🙏', ',');
  const decorate = (word: string): fc.Arbitrary<string> =>
    fc.tuple(leadEdgeArb, anyCase(word), tailEdgeArb).map(([l, w, t]) => l + w + t);
  const decorateAll = (words: readonly string[]): fc.Arbitrary<string[]> =>
    fc.tuple(...words.map(decorate));

  const phraseArb = fc.constantFrom(...STOP_PHRASES).map((p) => p.split(' '));

  const phraseOnlyArb = phraseArb.chain(decorateAll);

  const withMessagingArb = fc
    .tuple(
      phraseArb,
      fc.constantFrom(...MESSAGING_WORDS),
      fc.array(fc.oneof(safeWordArb, fc.constantFrom(...FILLER_TOKENS)), { maxLength: 2 }),
      fc.nat(),
    )
    .chain(([phrase, msg, others, pick]) => {
      const room = STOP_PHRASE_MAX_WORDS - phrase.length - 1;
      const kept = others.slice(0, Math.max(0, room));
      const at = pick % (kept.length + 2);
      const words =
        at <= kept.length
          ? [...kept.slice(0, at), msg, ...kept.slice(at), ...phrase]
          : [...kept, ...phrase, msg];
      return decorateAll(words);
    });

  it('routeCommand(body).command is STOP', () => {
    fc.assert(
      fc.property(fc.oneof(phraseOnlyArb, withMessagingArb), (words) => {
        const body = words.join(' ');
        fc.pre(localStopPhraseRule(normalizeMessage(body)));
        expect(routeCommand(body).command).toBe('STOP');
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });
});

/** Guard that the local predicate itself matches the design examples. */
describe('local Stop_Phrase predicate sanity', () => {
  it.each([
    ['mujhe msg mat bhejo', true],
    ['Mat bhejein!', true],
    ['مت بھیجو 🙏', true],
    ['please mat bhejo', false],
    ['paise mat bhejo?', false],
    ['yaad msg mat bhejo', false],
    ['bhai mujhe kal tak paise mat bhejo please', false],
  ] as const)('%s -> %s', (body, expected) => {
    expect(localStopPhraseRule(normalizeMessage(body))).toBe(expected);
  });
});
