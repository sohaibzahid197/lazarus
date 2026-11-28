// Test-only bug condition predicates for the roman-urdu-gaps spec
// (design.md, "Formal Specification"). Not exported from index.ts.
// The fixed production code does not expose isC1/isC2/isC3, so the
// preservation properties use these to keep C inputs out of their generators.
// The word lists are copied from bugfix.md, so the predicates do not follow
// later changes in production code.
import { ALIAS_TABLE } from './aliases.js';
import { normalizeMessage } from './normalize.js';
import { NON_STOP_KEYWORDS, wordCore } from './stopAliases.js';

export const FILLER_TOKENS: readonly string[] = Object.freeze(['mujhe', 'mujhay', 'please', 'plz', 'zara']);
export const STOP_PHRASES: readonly string[] = Object.freeze([
  'mat bhejo', 'mat bhejna', 'mat bhejein', 'mat bhejiye', 'مت بھیجو',
]);
export const MESSAGING_WORDS: readonly string[] = Object.freeze([
  'msg', 'msgs', 'sms', 'message', 'messages', 'text', 'texts', 'میسج', 'پیغام',
]);
const STOP_PHRASE_MAX_WORDS = 5;

const FILLER_SET: ReadonlySet<string> = new Set(FILLER_TOKENS);
const MESSAGING_SET: ReadonlySet<string> = new Set(MESSAGING_WORDS);
const NON_STOP_SET: ReadonlySet<string> = new Set(NON_STOP_KEYWORDS);
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200D\uFE0F\u20E3]/gu;
const TRAILING = /[.,!?:;]+$/;

/** The router's first-word rule: emoji removed, trailing `.,!?:;` stripped, lowercased. */
function keywordOf(token: string): string {
  return token.replace(EMOJI, '').replace(TRAILING, '').toLowerCase();
}

/** Same as the router's `firstWord`: an emoji-only first word is skipped. */
function firstWord(text: string): { token: string; rest: string } {
  let remaining = text;
  for (;;) {
    const space = remaining.indexOf(' ');
    const raw = space === -1 ? remaining : remaining.slice(0, space);
    const rest = space === -1 ? '' : remaining.slice(space + 1);
    const token = raw.replace(EMOJI, '');
    if (token !== '' || rest === '') return { token, rest };
    remaining = rest;
  }
}

/** C1: a leading Filler_Token followed by a command alias. */
export function isC1(body: string): boolean {
  const text = normalizeMessage(body);
  const { token, rest } = firstWord(text);
  if (!FILLER_SET.has(keywordOf(token)) || rest === '') return false;
  return ALIAS_TABLE.has(keywordOf(firstWord(rest).token));
}

/** C3: 1 to 5 words, Stop_Phrase as consecutive cores, and a Messaging_Word or phrase-only. */
export function isC3(body: string): boolean {
  const trimmed = normalizeMessage(body);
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

// --- C2 (Day_Only reminder), on a routed REMIND argument --------------------

const LEAD_WORDS: ReadonlySet<string> = new Set([
  'dilao', 'dilana', 'dila', 'dilaana', 'karao', 'karana', 'mujhe', 'mujhay', 'mjhe',
]);
const MAX_LEAD_WORDS = 2;
const PARSER_FILLERS: ReadonlySet<string> = new Set(['at', 'ko', 'baje', 'bajay', 'bajey', 'کو', 'بجے']);
const TOMORROW_DAYS: ReadonlySet<string> = new Set([
  'kal', 'کل', 'tomorrow', 'parson', 'parso', 'parsoon', 'parsun', 'پرسوں',
]);
const PERIOD_WORDS: ReadonlySet<string> = new Set([
  'morning', 'subah', 'صبح', 'evening', 'shaam', 'شام', 'night', 'raat', 'رات',
]);
const UNITS_EN: ReadonlySet<string> = new Set([
  'minute', 'minutes', 'min', 'mins', 'hour', 'hours', 'hr', 'hrs', 'day', 'days',
]);
const UNITS_UR: ReadonlySet<string> = new Set(['minute', 'ghante', 'ghanta', 'din', 'منٹ', 'گھنٹے', 'گھنٹہ', 'دن']);
const BAAD: ReadonlySet<string> = new Set(['baad', 'بعد']);
const D = '[0-9\u06F0-\u06F9]';
const TIME_LIKE = new RegExp(`^${D}+(?:[:.]${D}+)?(?:am|pm)?$`);
const AMOUNT = new RegExp(`^${D}{1,6}$`);

const isAmount = (w: string): boolean => AMOUNT.test(w) && /[1-9\u06F1-\u06F9]/.test(w);

/** True when the parser's `readRelative` would read something at index i. */
function startsRelative(tokens: readonly string[], i: number): boolean {
  const at = (k: number): string => tokens[k] ?? '';
  if (at(i) === 'in') return isAmount(at(i + 1)) && UNITS_EN.has(at(i + 2));
  return isAmount(at(i)) && UNITS_UR.has(at(i + 1)) && BAAD.has(at(i + 2));
}

/** C2: a tomorrow or day-after Day_Word with no clock, period or relative time after it. */
export function isC2(argument: string): boolean {
  const tokens = argument.split(/[ \t\n]+/).filter((t) => t !== '').map((t) => t.toLowerCase());
  const at = (k: number): string => tokens[k] ?? '';
  let i = 0;
  while (i < MAX_LEAD_WORDS && LEAD_WORDS.has(at(i))) i += 1;
  if (PARSER_FILLERS.has(at(i))) i += 1;
  if (startsRelative(tokens, i) || !TOMORROW_DAYS.has(at(i))) return false;
  const j = PARSER_FILLERS.has(at(i + 1)) ? i + 2 : i + 1;
  const next = at(j);
  return !TIME_LIKE.test(next) && !PERIOD_WORDS.has(next) && !startsRelative(tokens, j);
}
