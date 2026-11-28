// Feature: roman-urdu-gaps, Property 8: Kotlin asset parity and the one-way guarantee
//
// Part one (task 2): the new stopKeywordCheck covers every body the Legacy
// check covered, and stays sound (true implies routeCommand gives STOP).
// Part two (task 8.4): a TS interpreter that reads only the JSON round trip of
// stopAliasAsset() and follows StopAliasAsset.kt step by step agrees with
// stopKeywordCheck on every body.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  GATEWAY_PBT_OPTIONS,
  anyBody,
  fillerStopBody,
  stopAliasBody,
  stopPhraseBody,
} from './gateway.arbitraries.js';
import { stopKeywordCheck as stopKeywordCheckLegacy } from './legacy/stopAliases.legacy.js';
import { FILLER_TOKENS, MESSAGING_WORDS, STOP_PHRASES } from './roman-urdu-gaps.predicates.js';
import { routeCommand } from './router.js';
import { caseMutate, plainLatinWordArb } from './router.arbitraries.js';
import { STOP_ALIAS_LIST, stopAliasAsset, stopKeywordCheck } from './stopAliases.js';

const edgeArb = fc.constantFrom('', '!', '?', '.', '🙏', ',', '\u200D', '\uFE0F');
const wordArb: fc.Arbitrary<string> = fc
  .oneof(
    plainLatinWordArb,
    fc.constantFrom(...FILLER_TOKENS, ...MESSAGING_WORDS, ...STOP_ALIAS_LIST, 'mat', 'bhejo', 'مت', 'بھیجو'),
    fc.constantFrom(...STOP_PHRASES),
  )
  .chain((w) => fc.tuple(caseMutate(w), edgeArb).map(([c, e]) => c + e));

/** Short bodies built from fillers, STOP aliases, Stop_Phrases and Messaging_Words. */
const ruleBody: fc.Arbitrary<string> = fc
  .tuple(fc.array(wordArb, { minLength: 1, maxLength: 7 }), fc.constantFrom(' ', '  ', '\t', '\u00A0'))
  .map(([words, sep]) => words.join(sep));

const bodyArb: fc.Arbitrary<string> = fc.oneof(
  anyBody,
  stopAliasBody,
  ruleBody,
  fillerStopBody,
  stopPhraseBody,
  fc.string({ unit: 'binary', maxLength: 50 }),
);

describe('Property 8 (part one): superset and one-way guarantee', () => {
  /** **Validates: Requirements 2.13, 3.17** */
  it('Legacy stopKeywordCheck true implies stopKeywordCheck true', () => {
    fc.assert(
      fc.property(bodyArb, (b) => {
        if (stopKeywordCheckLegacy(b)) expect(stopKeywordCheck(b)).toBe(true);
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });

  /** **Validates: Requirements 2.13** */
  it('stopKeywordCheck true implies routeCommand gives STOP', () => {
    fc.assert(
      fc.property(bodyArb, (b) => {
        if (stopKeywordCheck(b)) expect(routeCommand(b).command).toBe('STOP');
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });
});

// ---------------------------------------------------------------------------
// assetInterpreter: a step-by-step TS copy of StopAliasAsset.kt. It reads only
// the parsed asset value and JS built-ins; no brain keyword constants or rules.
// ---------------------------------------------------------------------------

/** StopAliasAsset.kt fields after `parse`. */
interface ParsedAsset {
  readonly aliases: ReadonlySet<string>;
  readonly trailingPunctuation: string;
  readonly wordAliases: ReadonlySet<string>;
  readonly maxWords: number;
  readonly otherKeywords: ReadonlySet<string>;
  readonly fillers: ReadonlySet<string>;
  readonly phrases: readonly (readonly string[])[];
  readonly messagingWords: ReadonlySet<string>;
}

/** Kotlin `JsWhitespace.isJsWhitespace`: the listed chars, or category Zs. */
function isJsWhitespace(c: string): boolean {
  return '\t\n\u000B\f\r \u00A0\u2028\u2029\uFEFF'.includes(c) || /^\p{Zs}$/u.test(c);
}

/** Kotlin `JsWhitespace.trim`: drop whitespace chars from both ends. */
function wsTrim(s: string): string {
  let start = 0;
  let end = s.length;
  while (start < end && isJsWhitespace(s.charAt(start))) start++;
  while (end > start && isJsWhitespace(s.charAt(end - 1))) end--;
  return s.substring(start, end);
}

/** Kotlin `JsWhitespace.split`: words between whitespace runs, char by char. */
function wsSplit(s: string): string[] {
  const words: string[] = [];
  let current = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (!isJsWhitespace(c)) current += c;
    else if (current !== '') {
      words.push(current);
      current = '';
    }
  }
  if (current !== '') words.push(current);
  return words;
}

/** Kotlin `JsWhitespace.firstToken`. */
function wsFirstToken(s: string): string {
  for (let i = 0; i < s.length; i++) if (isJsWhitespace(s.charAt(i))) return s.substring(0, i);
  return s;
}

/** Kotlin `isEdge`: categories P*, S*, M* and Cf of one code point. */
function isEdge(codePoint: number): boolean {
  return /^[\p{P}\p{S}\p{M}\p{Cf}]$/u.test(String.fromCodePoint(codePoint));
}

const isHigh = (u: number): boolean => u >= 0xd800 && u <= 0xdbff;
const isLow = (u: number): boolean => u >= 0xdc00 && u <= 0xdfff;

/** Java `String.codePointBefore(index)`. */
function codePointBefore(s: string, index: number): number {
  const low = s.charCodeAt(index - 1);
  if (isLow(low) && index >= 2 && isHigh(s.charCodeAt(index - 2))) {
    return s.codePointAt(index - 2) ?? low;
  }
  return low;
}

const charCount = (cp: number): number => (cp > 0xffff ? 2 : 1);

/** Kotlin `wordCore`: cut edge code points from both ends, then lowercase. */
function ktWordCore(word: string): string {
  let start = 0;
  let end = word.length;
  while (start < end && isEdge(word.codePointAt(start) ?? 0)) start += charCount(word.codePointAt(start) ?? 0);
  while (end > start && isEdge(codePointBefore(word, end))) end -= charCount(codePointBefore(word, end));
  return word.substring(start, end).toLowerCase();
}

/** Kotlin `strippedKeyword`: trailing run of punctuation chars removed, lowercased. */
function ktStrippedKeyword(asset: ParsedAsset, word: string): string {
  let end = word.length;
  while (end > 0 && asset.trailingPunctuation.includes(word.charAt(end - 1))) end--;
  return word.substring(0, end).toLowerCase();
}

/** Kotlin `normalize`: NFKC, then JS-whitespace trim. */
function ktNormalize(body: string): string {
  return wsTrim(body.normalize('NFKC'));
}

function ktWordRule(asset: ParsedAsset, words: readonly string[]): boolean {
  if (words.length > asset.maxWords) return false;
  if (asset.otherKeywords.has(ktWordCore(words[0] ?? ''))) return false;
  return words.some((w) => asset.wordAliases.has(ktWordCore(w)));
}

function ktFillerRule(asset: ParsedAsset, words: readonly string[]): boolean {
  if (words.length < 2) return false;
  return (
    asset.fillers.has(ktStrippedKeyword(asset, words[0] ?? '')) &&
    asset.aliases.has(ktStrippedKeyword(asset, words[1] ?? ''))
  );
}

function ktHasPhraseAt(cores: readonly string[], phrase: readonly string[], at: number): boolean {
  return phrase.every((w, k) => cores[at + k] === w);
}

function ktFindPhrase(asset: ParsedAsset, cores: readonly string[]): readonly string[] | null {
  for (const phrase of asset.phrases) {
    for (let at = 0; at <= cores.length - phrase.length; at++) {
      if (ktHasPhraseAt(cores, phrase, at)) return phrase;
    }
  }
  return null;
}

function ktIsPhraseOnly(cores: readonly string[], phrase: readonly string[]): boolean {
  const kept = cores.filter((c) => c !== '');
  return kept.length === phrase.length && ktHasPhraseAt(kept, phrase, 0);
}

function ktPhraseRule(asset: ParsedAsset, words: readonly string[]): boolean {
  if (words.length > asset.maxWords) return false;
  const cores = words.map(ktWordCore);
  if (asset.otherKeywords.has(cores[0] ?? '')) return false;
  const phrase = ktFindPhrase(asset, cores);
  if (phrase === null) return false;
  return cores.some((c) => asset.messagingWords.has(c)) || ktIsPhraseOnly(cores, phrase);
}

function ktMatchesRules(asset: ParsedAsset, normalized: string): boolean {
  if (normalized === '') return false;
  const words = wsSplit(normalized);
  return ktWordRule(asset, words) || ktFillerRule(asset, words) || ktPhraseRule(asset, words);
}

/** Kotlin `matches`. */
function ktMatches(asset: ParsedAsset, body: string): boolean {
  const trimmed = wsTrim(body);
  if (trimmed === '') return false;
  const keyword = ktStrippedKeyword(asset, wsFirstToken(trimmed));
  return asset.aliases.has(keyword) || ktMatchesRules(asset, ktNormalize(body));
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Kotlin `stringList`. */
function stringList(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (const x of v as unknown[]) {
    if (typeof x !== 'string') return null;
    out.push(x);
  }
  return out;
}

/** Kotlin `nonEmptyStrings`. */
function nonEmptyStrings(v: unknown): string[] | null {
  const list = stringList(v);
  return list !== null && list.length > 0 && list.every((s) => s !== '') ? list : null;
}

/** Kotlin `splitPhrases`. */
function splitPhrases(phrases: readonly string[]): string[][] | null {
  const out: string[][] = [];
  for (const p of phrases) {
    const w = p.split(' ');
    if (w.length < 2 || w.some((x) => x === '')) return null;
    out.push(w);
  }
  return out;
}

/** Kotlin `StopAliasAsset.parse` on an already parsed JSON value. */
function parseAsset(root: unknown): ParsedAsset | null {
  if (!isObj(root) || root['v'] !== 3) return null;
  const aliases = nonEmptyStrings(root['aliases']);
  const punctuation = root['trailingPunctuation'];
  const marker = root['stopMarker'];
  const rule = root['wordRule'];
  const fillerRule = root['fillerRule'];
  const phraseRule = root['phraseRule'];
  if (aliases === null || typeof punctuation !== 'string') return null;
  if (typeof marker !== 'string' || marker === '') return null;
  if (!isObj(rule) || !isObj(fillerRule) || !isObj(phraseRule)) return null;
  const wordAliases = nonEmptyStrings(rule['aliases']);
  const rawMax = rule['maxWords'];
  const others = stringList(rule['otherKeywords']);
  const fillers = nonEmptyStrings(fillerRule['fillers']);
  const rawPhrases = nonEmptyStrings(phraseRule['phrases']);
  const phrases = rawPhrases === null ? null : splitPhrases(rawPhrases);
  const messaging = nonEmptyStrings(phraseRule['messagingWords']);
  if (typeof rawMax !== 'number' || Math.trunc(rawMax) < 1) return null;
  if (wordAliases === null || others === null || fillers === null) return null;
  if (phrases === null || messaging === null) return null;
  return {
    aliases: new Set(aliases),
    trailingPunctuation: punctuation,
    wordAliases: new Set(wordAliases),
    maxWords: Math.trunc(rawMax),
    otherKeywords: new Set(others),
    fillers: new Set(fillers),
    phrases,
    messagingWords: new Set(messaging),
  };
}

/** Parses `asset` like StopAliasAsset.kt and runs `matches(body)`; null when the asset is rejected. */
function assetInterpreter(asset: unknown, body: string): boolean | null {
  const parsed = parseAsset(asset);
  return parsed === null ? null : ktMatches(parsed, body);
}

/** Bodies that stress NFKC, ZWJ, NBSP and FEFF handling around the rule words. */
const unicodeVariantBody: fc.Arbitrary<string> = fc
  .tuple(
    fc.oneof(fillerStopBody, stopPhraseBody, stopAliasBody),
    fc.constantFrom('', '\uFEFF', '\u00A0', '\u200D', '\u3000', '\u2028', '\u001C', '\u0085', '\u180E'),
    fc.constantFrom('', '\uFEFF', '\u00A0', '\u200D', '\u3000', '\u001F', '\uFF01'),
  )
  .map(([b, lead, trail]) => lead + b + trail);

const parityBody: fc.Arbitrary<string> = fc.oneof(bodyArb, unicodeVariantBody);

describe('Property 8 (part two): Kotlin asset parity', () => {
  const asset: unknown = JSON.parse(JSON.stringify(stopAliasAsset()));

  it('the JSON round trip of stopAliasAsset() is accepted by the interpreter', () => {
    expect(assetInterpreter(asset, 'STOP')).toBe(true);
    expect(assetInterpreter(asset, 'mujhe msg mat bhejo')).toBe(true);
    expect(assetInterpreter(asset, 'zara band karo')).toBe(true);
    expect(assetInterpreter(asset, 'dukaan kab band hoti hai')).toBe(false);
  });

  /** **Validates: Requirements 2.12, 2.13, 3.17** */
  it('assetInterpreter(asset, body) equals stopKeywordCheck(body) for every body', () => {
    fc.assert(
      fc.property(parityBody, (b) => {
        expect(assetInterpreter(asset, b)).toBe(stopKeywordCheck(b));
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });
});
