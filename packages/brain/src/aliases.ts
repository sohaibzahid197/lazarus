import type { Command } from './router.types.js';

/** Lowercase keyword to Command. English, Roman Urdu and Urdu script. */
export const ALIAS_TABLE: ReadonlyMap<string, Command> = new Map<string, Command>([
  ['help', 'HELP'],
  ['stop', 'STOP'],
  ['start', 'START'],
  ['scam', 'SCAM'],
  ['remind', 'REMIND'],
  ['translate', 'TRANSLATE'],
  ['list', 'LIST'],
  ['cancel', 'CANCEL'],
  ['madad', 'HELP'],
  ['band', 'STOP'],
  ['shuru', 'START'],
  ['dhoka', 'SCAM'],
  ['yaad', 'REMIND'],
  ['tarjuma', 'TRANSLATE'],
  ['fehrist', 'LIST'],
  ['mansookh', 'CANCEL'],
  ['مدد', 'HELP'],
  ['بند', 'STOP'],
  ['شروع', 'START'],
  ['دھوکہ', 'SCAM'],
  ['یاد', 'REMIND'],
  ['ترجمہ', 'TRANSLATE'],
  ['فہرست', 'LIST'],
  ['منسوخ', 'CANCEL'],
]);

/**
 * Leading words the router may skip once when a command alias follows
 * (roman-urdu-gaps, Requirement 2.3). None of them is an ALIAS_TABLE key.
 */
export const FILLER_TOKENS: readonly string[] = Object.freeze([
  'mujhe',
  'mujhay',
  'please',
  'plz',
  'zara',
]);

export const ROMAN_URDU_ALIASES: ReadonlySet<string> = new Set([
  'madad',
  'band',
  'shuru',
  'dhoka',
  'yaad',
  'tarjuma',
  'fehrist',
  'mansookh',
]);

/** Canonical English keyword used by the printer. */
export const ENGLISH_KEYWORD: Readonly<Record<Exclude<Command, 'QUESTION'>, string>> = {
  HELP: 'HELP',
  STOP: 'STOP',
  START: 'START',
  SCAM: 'SCAM',
  REMIND: 'REMIND',
  TRANSLATE: 'TRANSLATE',
  LIST: 'LIST',
  CANCEL: 'CANCEL',
};
