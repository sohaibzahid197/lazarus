// Scam_Parser and Scam_Printer: model output <-> Scam_Result. Pure: no I/O,
// no clock, no randomness. Markdown is stripped by the service before
// `parseScam`, so the round trip is exact for every valid Scam_Result.
//
// Judge fixes: the reply always carries exactly one verdict label, never a
// raw model word. The parser reads `LIKELY SCAM: ...`, `SCAM - ...`,
// `VERDICT: SCAM` (with the Reason on the same or the next line) and JSON
// such as `{"verdict":"SCAM","reason":"..."}`, in any of the 3 Languages.
// Any label the model put at the start of its Reason is removed. Output with
// no recognizable verdict gives UNSURE with the fixed Reason, never the
// model's text.
// _Requirements: 9.2, 9.3, 9.5, 9.6, 9.7_
import type { Language } from './router.types.js';
import type { ScamResult, ScamVerdict } from './answer.types.js';
import { FIXED_TEXTS, MAX_REASON_CODE_POINTS } from './answer.texts.js';
import { normalizeMessage } from './normalize.js';
import { LANGUAGES } from './router.types.js';

/**
 * Verdict phrases the parser accepts, in every Language: the printed labels,
 * the canonical tokens and common model wordings. Lowercase, normalized.
 * SAFE phrases are listed before SCAM ones so `not a scam` is SAFE.
 */
const PHRASES: readonly (readonly [string, ScamVerdict])[] = (() => {
  const list: [string, ScamVerdict][] = [];
  for (const language of LANGUAGES) {
    const words = FIXED_TEXTS[language].scamWord;
    list.push([words.SAFE, 'SAFE'], [words.UNSURE, 'UNSURE'], [words.SCAM, 'SCAM']);
  }
  list.push(
    ['not a scam', 'SAFE'], ['not scam', 'SAFE'], ['safe', 'SAFE'], ['legit', 'SAFE'], ['legitimate', 'SAFE'],
    ['mehfooz', 'SAFE'], ['محفوظ', 'SAFE'],
    ['not sure', 'UNSURE'], ['uncertain', 'UNSURE'], ['unsure', 'UNSURE'], ['unknown', 'UNSURE'],
    ['likely scam', 'SCAM'], ['probably scam', 'SCAM'], ['scam', 'SCAM'], ['fraud', 'SCAM'],
    ['dhoka', 'SCAM'], ['دھوکہ', 'SCAM'],
  );
  const seen = new Set<string>();
  return list
    .map(([p, v]) => [normalizeMessage(p).toLowerCase(), v] as const)
    .filter(([p]) => (seen.has(p) ? false : (seen.add(p), true)))
    .sort((a, b) => b[0].length - a[0].length);
})();

/** Header words a model may put before the verdict or the Reason. */
const VERDICT_HEADERS = ['verdict', 'label', 'result', 'answer', 'classification', 'faisla', 'فیصلہ'];
const REASON_HEADERS = ['reason', 'why', 'because', 'explanation', 'wajah', 'وجہ'];
/** Separators after a label or header: colon, dash, en/em dash, full stop, comma, Urdu full stop. */
const SEPARATOR = /^\s*[:\-–—.,۔،]+\s*/u;
const VERDICT_KEYS = ['verdict', 'label', 'result', 'classification', 'answer'];
const REASON_KEYS = ['reason', 'explanation', 'why', 'details', 'message'];

/** Caps `text` to MAX_REASON_CODE_POINTS code points; trims a trailing space left by the cut. */
function capReason(text: string): string {
  const points = Array.from(text);
  if (points.length <= MAX_REASON_CODE_POINTS) return text;
  return points.slice(0, MAX_REASON_CODE_POINTS).join('').trimEnd();
}

/** `text` with `word` removed from its start when a separator (or the end) follows it. */
function stripLead(text: string, word: string): string | null {
  if (!text.toLowerCase().startsWith(word)) return null;
  const rest = text.slice(word.length);
  if (rest === '') return '';
  const sep = SEPARATOR.exec(rest);
  return sep === null ? null : rest.slice(sep[0].length);
}

/** Removes a leading header such as `Verdict:` or `Reason -`. */
function stripHeader(text: string, headers: readonly string[]): string {
  for (const h of headers) {
    const rest = stripLead(text, h);
    if (rest !== null) return rest;
  }
  return text;
}

/** A verdict phrase at the start of `line` followed by a separator or the end, and the rest. */
function leadingVerdict(line: string): { verdict: ScamVerdict; rest: string } | null {
  for (const [phrase, verdict] of PHRASES) {
    const rest = stripLead(line, phrase);
    if (rest !== null) return { verdict, rest };
  }
  return null;
}

/** The phrase as a whole value (`"SCAM"`, `"likely scam"`), or null. */
function verdictValue(value: string): ScamVerdict | null {
  const key = normalizeMessage(value).toLowerCase().replace(/[.!]+$/u, '');
  return PHRASES.find(([p]) => p === key)?.[1] ?? null;
}

/** Reason with headers and repeated labels removed, normalized; '' when nothing is left. */
function cleanReason(raw: string): string {
  let text = normalizeMessage(raw);
  for (let i = 0; i < 3; i += 1) {
    const before = text;
    text = stripHeader(text, REASON_HEADERS);
    const label = leadingVerdict(text);
    if (label !== null) text = label.rest;
    text = normalizeMessage(text);
    if (text === before) break;
  }
  return verdictValue(text) === null ? capReason(text) : '';
}

function result(verdict: ScamVerdict, reason: string, language: Language): ScamResult {
  return { verdict, reason: reason === '' ? FIXED_TEXTS[language].scamReason[verdict] : reason };
}

/** Result for output with no recognizable verdict (Requirement 9.5): fixed text, never model text. */
function unparseable(language: Language): ScamResult {
  return { verdict: 'UNSURE', reason: FIXED_TEXTS[language].scamReason.unparseable };
}

function readField(obj: Readonly<Record<string, unknown>>, keys: readonly string[]): string | null {
  for (const [k, v] of Object.entries(obj)) {
    if (keys.includes(k.toLowerCase()) && typeof v === 'string') return v;
  }
  return null;
}

/** `{"verdict": ..., "reason": ...}` anywhere in the output, or null. */
function parseJson(output: string, language: Language): ScamResult | null {
  const start = output.indexOf('{');
  const end = output.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  let value: unknown;
  try {
    value = JSON.parse(output.slice(start, end + 1));
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const obj = value as Readonly<Record<string, unknown>>;
  const verdictText = readField(obj, VERDICT_KEYS);
  if (verdictText === null) return null;
  const verdict = verdictValue(verdictText) ?? leadingVerdict(normalizeMessage(verdictText).toLowerCase())?.verdict ?? 'UNSURE';
  return result(verdict, cleanReason(readField(obj, REASON_KEYS) ?? ''), language);
}

/** Lines with a non-whitespace character, normalized. */
function contentLines(output: string): string[] {
  return output
    .split(/\r\n|\r|\n/)
    .map((l) => normalizeMessage(l))
    .filter((l) => l !== '');
}

/**
 * Parses model output into a Scam_Result. Total: never throws.
 * - JSON with a verdict field: that verdict and its Reason.
 * - Otherwise the first of the first 3 lines that starts (after an optional
 *   `Verdict:` header) with a verdict phrase and a separator. The Reason is
 *   the rest of that line, or the next line when the rest is blank.
 * - No verdict found, or blank output: UNSURE with the fixed unparseable Reason.
 * - Blank or label-only Reason: the fixed Reason for the verdict (9.7).
 */
export function parseScam(output: string, language: Language): ScamResult {
  const json = parseJson(output, language);
  if (json !== null) return json;
  const lines = contentLines(output);
  for (let i = 0; i < Math.min(lines.length, 3); i += 1) {
    const line = stripHeader(lines[i] ?? '', VERDICT_HEADERS);
    const found = leadingVerdict(line);
    if (found === null) continue;
    const sameLine = cleanReason(found.rest);
    const reason = sameLine !== '' ? sameLine : cleanReason(lines[i + 1] ?? '');
    return result(found.verdict, reason, language);
  }
  return unparseable(language);
}

/** Formats a Scam_Result as `<localized verdict label>: <reason>`. No shortening. */
export function printScam(result: ScamResult, language: Language): string {
  return `${FIXED_TEXTS[language].scamWord[result.verdict]}: ${result.reason}`;
}
