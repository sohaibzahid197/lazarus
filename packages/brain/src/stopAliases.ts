import { ALIAS_TABLE, FILLER_TOKENS } from './aliases.js';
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

/**
 * Two-word "do not send" opt-outs (roman-urdu-gaps, Requirement 2.11).
 * Single-spaced; each splits into 2 or more words.
 */
export const STOP_PHRASES: readonly string[] = Object.freeze([
  'mat bhejo',
  'mat bhejna',
  'mat bhejein',
  'mat bhejiye',
  'مت بھیجو',
]);

/** Words that make a short Stop_Phrase message an opt-out ("mujhe msg mat bhejo"). */
export const MESSAGING_WORDS: readonly string[] = Object.freeze([
  'msg',
  'msgs',
  'sms',
  'message',
  'messages',
  'text',
  'texts',
  'میسج',
  'پیغام',
]);

/** A message of at most this many words can be STOP by the phrase rule. */
export const STOP_PHRASE_MAX_WORDS = STOP_WORD_MAX_WORDS;

/** Regex matching a run of KEYWORD_TRAILING_PUNCTUATION at the end of a string. */
export function trailingPunctuationRegex(): RegExp {
  const escaped = KEYWORD_TRAILING_PUNCTUATION.replace(/[\\\]^-]/g, '\\$&');
  return new RegExp(`[${escaped}]+$`);
}

const TRAILING = trailingPunctuationRegex();
const STOP_SET: ReadonlySet<string> = new Set(STOP_ALIAS_LIST);
const WORD_STOP_SET: ReadonlySet<string> = new Set(STOP_WORD_ALIASES);
const NON_STOP_SET: ReadonlySet<string> = new Set(NON_STOP_KEYWORDS);
const FILLER_SET: ReadonlySet<string> = new Set(FILLER_TOKENS);
const MESSAGING_SET: ReadonlySet<string> = new Set(MESSAGING_WORDS);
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

/** True when the words of `phrase` appear in `cores` starting at index `at`. */
function hasPhraseAt(cores: readonly string[], phrase: readonly string[], at: number): boolean {
  return phrase.every((word, k) => cores[at + k] === word);
}

/** The first Stop_Phrase (as words) found at consecutive indexes of `cores`, or null. */
function findPhrase(cores: readonly string[]): readonly string[] | null {
  for (const p of STOP_PHRASES) {
    const phrase = p.split(' ');
    for (let at = 0; at + phrase.length <= cores.length; at++) {
      if (hasPhraseAt(cores, phrase, at)) return phrase;
    }
  }
  return null;
}

/** True when the non-empty cores are exactly the phrase words. */
function isPhraseOnly(cores: readonly string[], phrase: readonly string[]): boolean {
  const kept = cores.filter((c) => c !== '');
  return kept.length === phrase.length && hasPhraseAt(kept, phrase, 0);
}

/**
 * STOP phrase rule (roman-urdu-gaps, Requirement 2.11), applied to the
 * NFKC-normalized body: 1 to STOP_PHRASE_MAX_WORDS words, the first word is not
 * another command keyword, a Stop_Phrase appears as consecutive word cores, and
 * either some core is a Messaging_Word or the message is only the Stop_Phrase.
 */
export function stopPhraseRule(body: string): boolean {
  const trimmed = body.trim();
  if (trimmed === '') return false;
  const words = trimmed.split(WHITESPACE);
  if (words.length > STOP_PHRASE_MAX_WORDS) return false;
  const cores = words.map(wordCore);
  if (NON_STOP_SET.has(cores[0] ?? '')) return false;
  const phrase = findPhrase(cores);
  if (phrase === null) return false;
  return cores.some((c) => MESSAGING_SET.has(c)) || isPhraseOnly(cores, phrase);
}

/** A word with trailing KEYWORD_TRAILING_PUNCTUATION stripped, lowercased. No emoji removal. */
function strippedKeyword(word: string): string {
  return word.replace(TRAILING, '').toLowerCase();
}

/**
 * Filler STOP rule (roman-urdu-gaps, Requirement 2.4): the first word is a
 * Filler_Token and the second word is a STOP alias ("zara band karo"). Words
 * keep their emoji, so this is stricter than the router's filler skip and a
 * true result always means the router routes STOP too.
 */
export function fillerStopRule(body: string): boolean {
  const words = body.trim().split(WHITESPACE);
  const [w0, w1] = words;
  if (w0 === undefined || w1 === undefined) return false;
  return FILLER_SET.has(strippedKeyword(w0)) && STOP_SET.has(strippedKeyword(w1));
}

/** The rule-based STOP checks, applied to the NFKC-normalized body. */
function stopRules(normalized: string): boolean {
  return stopWordRule(normalized) || fillerStopRule(normalized) || stopPhraseRule(normalized);
}

/**
 * Reference model of the Kotlin fallback (Requirement 9.13 glossary definition).
 * The raw first token with trailing punctuation stripped and lowercased is a
 * STOP alias (no NFKC, as before), or the STOP word, filler or phrase rule
 * holds for the NFKC-normalized body.
 */
export function stopKeywordCheck(body: string): boolean {
  const trimmed = body.trim();
  if (trimmed === '') return false;
  const token = trimmed.split(WHITESPACE, 1)[0] ?? '';
  return STOP_SET.has(strippedKeyword(token)) || stopRules(normalizeMessage(body));
}

/** Shape of the build-time `stop_aliases.json` asset read by the Kotlin check. */
export interface StopAliasAsset {
  readonly v: 3;
  readonly aliases: readonly string[];
  readonly trailingPunctuation: string;
  readonly stopMarker: string;
  readonly wordRule: {
    readonly aliases: readonly string[];
    readonly maxWords: number;
    readonly otherKeywords: readonly string[];
  };
  /** Filler STOP rule data. */
  readonly fillerRule: { readonly fillers: readonly string[] };
  /** STOP phrase rule data. Reuses wordRule.maxWords and wordRule.otherKeywords. */
  readonly phraseRule: {
    readonly phrases: readonly string[];
    readonly messagingWords: readonly string[];
  };
}

/** The asset value written by the export script. Returns a fresh object each call. */
export function stopAliasAsset(): StopAliasAsset {
  return {
    v: 3,
    aliases: [...STOP_ALIAS_LIST],
    trailingPunctuation: KEYWORD_TRAILING_PUNCTUATION,
    stopMarker: STOP_MARKER,
    wordRule: {
      aliases: [...STOP_WORD_ALIASES],
      maxWords: STOP_WORD_MAX_WORDS,
      otherKeywords: [...NON_STOP_KEYWORDS],
    },
    fillerRule: { fillers: [...FILLER_TOKENS] },
    phraseRule: {
      phrases: [...STOP_PHRASES],
      messagingWords: [...MESSAGING_WORDS],
    },
  };
}
