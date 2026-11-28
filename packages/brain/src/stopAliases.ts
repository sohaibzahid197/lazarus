import { ALIAS_TABLE } from './aliases.js';
import { normalizeMessage } from './normalize.js';

/** Keys of ALIAS_TABLE that map to STOP, in table order: ['stop', 'band', 'بند']. */
export const STOP_ALIAS_LIST: readonly string[] = Object.freeze(
  [...ALIAS_TABLE].filter(([, command]) => command === 'STOP').map(([alias]) => alias),
);

/** The characters the Command_Router strips from the end of the first token. */
export const KEYWORD_TRAILING_PUNCTUATION = '.,!?:;';

/** Fixed value stored in a Pending_Stop_Record in place of the body. */
export const STOP_MARKER = 'STOP';

/**
 * STOP words that count anywhere in a short message, not only as the first
 * word. Only `stop`: `band` and `بند` are ordinary Urdu words ("dukaan kab band
 * hoti hai"), so they stay first-word only.
 */
export const STOP_WORD_ALIASES: readonly string[] = Object.freeze(['stop']);

/** A message of at most this many words that contains a STOP word is STOP. */
export const STOP_WORD_MAX_WORDS = 5;

/** Every other command keyword. A message that starts with one is never STOP by the word rule. */
export const NON_STOP_KEYWORDS: readonly string[] = Object.freeze(
  [...ALIAS_TABLE].filter(([, command]) => command !== 'STOP').map(([alias]) => alias),
);

/** Regex matching a run of KEYWORD_TRAILING_PUNCTUATION at the end of a string. */
export function trailingPunctuationRegex(): RegExp {
  const escaped = KEYWORD_TRAILING_PUNCTUATION.replace(/[\\\]^-]/g, '\\$&');
  return new RegExp(`[${escaped}]+$`);
}

const TRAILING = trailingPunctuationRegex();
const STOP_SET: ReadonlySet<string> = new Set(STOP_ALIAS_LIST);
const WORD_STOP_SET: ReadonlySet<string> = new Set(STOP_WORD_ALIASES);
const NON_STOP_SET: ReadonlySet<string> = new Set(NON_STOP_KEYWORDS);
/** Punctuation, symbols (so emoji), marks and format characters (ZWJ) at the ends of a word. */
const WORD_EDGES = /^[\p{P}\p{S}\p{M}\p{Cf}]+|[\p{P}\p{S}\p{M}\p{Cf}]+$/gu;
const WHITESPACE = /\s+/;

/** A word with punctuation, symbols, marks and format characters cut from both ends, lowercased. */
export function wordCore(word: string): string {
  return word.replace(WORD_EDGES, '').toLowerCase();
}

/**
 * STOP word rule, shared by the Command_Router and the Kotlin fallback (both
 * apply it to the NFKC-normalized body): split on whitespace, and answer true when it
 * has 1 to STOP_WORD_MAX_WORDS words, its first word is not another command
 * keyword, and some word is a STOP word ("please stop sending me messages").
 */
export function stopWordRule(body: string): boolean {
  const trimmed = body.trim();
  if (trimmed === '') return false;
  const words = trimmed.split(WHITESPACE);
  if (words.length > STOP_WORD_MAX_WORDS) return false;
  if (NON_STOP_SET.has(wordCore(words[0] ?? ''))) return false;
  return words.some((w) => WORD_STOP_SET.has(wordCore(w)));
}

/**
 * Reference model of the Kotlin fallback (Requirement 9.13 glossary definition).
 * The raw first token with trailing punctuation stripped and lowercased is a
 * STOP alias (no NFKC, as before), or the STOP word rule holds for the
 * NFKC-normalized body, exactly as the Command_Router applies it.
 */
export function stopKeywordCheck(body: string): boolean {
  const trimmed = body.trim();
  if (trimmed === '') return false;
  const token = trimmed.split(WHITESPACE, 1)[0] ?? '';
  const keyword = token.replace(TRAILING, '').toLowerCase();
  return STOP_SET.has(keyword) || stopWordRule(normalizeMessage(body));
}

/** Shape of the build-time `stop_aliases.json` asset read by the Kotlin check. */
export interface StopAliasAsset {
  readonly v: 2;
  readonly aliases: readonly string[];
  readonly trailingPunctuation: string;
  readonly stopMarker: string;
  readonly wordRule: {
    readonly aliases: readonly string[];
    readonly maxWords: number;
    readonly otherKeywords: readonly string[];
  };
}

/** The asset value written by the export script. Returns a fresh object each call. */
export function stopAliasAsset(): StopAliasAsset {
  return {
    v: 2,
    aliases: [...STOP_ALIAS_LIST],
    trailingPunctuation: KEYWORD_TRAILING_PUNCTUATION,
    stopMarker: STOP_MARKER,
    wordRule: {
      aliases: [...STOP_WORD_ALIASES],
      maxWords: STOP_WORD_MAX_WORDS,
      otherKeywords: [...NON_STOP_KEYWORDS],
    },
  };
}
