import { ALIAS_TABLE, FILLER_TOKENS } from './aliases.js';
import { detectLanguage } from './language.js';
import { normalizeMessage } from './normalize.js';
import type { Command, Language, RoutedCommand } from './router.types.js';
import { stopPhraseRule, stopWordRule, trailingPunctuationRegex } from './stopAliases.js';

const TRAILING_PUNCT = trailingPunctuationRegex();
const FILLER_SET: ReadonlySet<string> = new Set(FILLER_TOKENS);
const ARG_REQUIRED: ReadonlySet<Command> = new Set<Command>(['SCAM', 'REMIND', 'TRANSLATE']);
/** Emoji code points (pictographs, skin tones, ZWJ, variation selector, keycap, flags). */
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200D\uFE0F\u20E3]/gu;
/** One token of 1 to 3 ASCII or Extended Arabic-Indic digits. */
const SLOT_TOKEN = /^[0-9\u06F0-\u06F9]{1,3}$/;

/** Requirement 1.2–1.6: LIST and CANCEL only in their strict form, else QUESTION. */
function strictForm(
  command: 'LIST' | 'CANCEL',
  rest: string,
  text: string,
  language: Language,
): RoutedCommand {
  const question: RoutedCommand = { command: 'QUESTION', argument: text, language, argumentMissing: false };
  if (command === 'LIST') {
    return rest === '' ? { command, argument: '', language, argumentMissing: false } : question;
  }
  if (rest === '') return { command, argument: '', language, argumentMissing: true };
  return SLOT_TOKEN.test(rest) ? { command, argument: rest, language, argumentMissing: false } : question;
}

/** First word with its emoji removed, and the rest; an emoji-only first word is skipped. */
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

/** STOP word rule or STOP phrase rule (roman-urdu-gaps design, step 5). */
function stopRulesHold(text: string): boolean {
  return stopWordRule(text) || stopPhraseRule(text);
}

/**
 * Classify an SMS body into one command. Total and pure. A short message with
 * a STOP word or a STOP phrase is STOP; otherwise it decides on the first
 * word, with emoji removed.
 */
export function routeCommand(input: string): RoutedCommand {
  const text = normalizeMessage(input);
  const language = detectLanguage(input);
  const routed = routeFirstWord(text, language);
  if (routed.command !== 'STOP' && stopRulesHold(text)) {
    return { command: 'STOP', argument: text, language, argumentMissing: false };
  }
  return routed;
}

/** A token as a lookup key: emoji removed, trailing `.,!?:;` removed, lowercased. */
function keywordOf(token: string): string {
  return token.replace(EMOJI, '').replace(TRAILING_PUNCT, '').toLowerCase();
}

/**
 * Routing by the first word, skipping one leading Filler_Token when the next
 * word is a command alias (roman-urdu-gaps, Requirements 2.1, 2.3, 3.1–3.3).
 */
function routeFirstWord(text: string, language: Language): RoutedCommand {
  const { token, rest } = firstWord(text);
  if (FILLER_SET.has(keywordOf(token)) && rest !== '' && ALIAS_TABLE.has(keywordOf(firstWord(rest).token))) {
    return routeWords(rest, language);
  }
  return routeWords(text, language);
}

/** Routing by the first word only (Requirements 1, 2, 3 of the router spec). */
function routeWords(text: string, language: Language): RoutedCommand {
  const { token, rest } = firstWord(text);
  const command = ALIAS_TABLE.get(keywordOf(token));
  if (command === undefined) {
    return { command: 'QUESTION', argument: text, language, argumentMissing: false };
  }
  if (command === 'LIST' || command === 'CANCEL') {
    return strictForm(command, rest, text, language);
  }
  return {
    command,
    argument: rest,
    language,
    argumentMissing: ARG_REQUIRED.has(command) && rest === '',
  };
}
