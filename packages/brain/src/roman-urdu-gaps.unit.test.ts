// Feature: roman-urdu-gaps, bug condition exploration (unit probes).
//
// The 10 Probe_Messages from docs/kiro-journal.md ("MCP: lazarus-brain server")
// chained through routeCommand, parseReminder, resolveDueTime and formatWhen at
// the Probe time 2026-11-28T15:00:00+05:00, plus the extra cases and the
// overlap edges from design.md.
//
// These tests encode the EXPECTED behavior. On the unfixed code the gap cases
// fail, which confirms the bugs. They pass after task 7.
//
// Counterexamples observed on UNFIXED code (task 1 run):
// - Gap 1, "mujhe yaad dilana 8pm namaz": routes QUESTION (argument is the
//   whole message), expected REMIND "dilana 8pm namaz".
// - Gap 1, "mujhe madad chahiye": routes QUESTION, expected HELP.
// - Gap 1/3 overlap, "zara band karo": routes QUESTION and
//   stopKeywordCheck is false, expected STOP and true.
// - Gap 2, "yaad karao parson doctor" and parseReminder('karao parson doctor'):
//   { ok: false, error: 'no-time' }, expected clock dayAfter 09:00 "doctor".
// - Gap 3, "mujhe msg mat bhejo": routes QUESTION and stopKeywordCheck is
//   false, expected STOP and true.
// - Gap 3, "Mat bhejein!" and "مت بھیجو 🙏": route QUESTION, expected STOP.
// - Gap 3 overlap, "mujhe yaad msg mat bhejo": routes QUESTION, expected STOP.
// Property counterexamples (roman-urdu-gaps.bugcondition.property.test.ts):
// - C1: ["mujhe", "help", ""] routes QUESTION, expected HELP.
// - C2: parseReminder("kal ڈاکٹر") is no-time, expected clock tomorrow 09:00.
// - C3: "mat bhejo" routes QUESTION, expected STOP.
// The 7 working probes and the QUESTION cases ("dukaan kab band hoti hai",
// "paise mat bhejo?", "pin mat bhejo") pass on the unfixed code.
//
// _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.5, 2.6, 2.9, 2.11, 3.14, 3.19, 3.20_
import { describe, expect, it } from 'vitest';
import { routeCommand } from './router.js';
import { stopKeywordCheck } from './stopAliases.js';
import { parseReminder } from './reminder.parse.js';
import { resolveDueTime } from './reminder.resolve.js';
import { formatWhen } from './reminder.clock.js';

/** Probe time: 2026-11-28 15:00 Pakistan_Time. */
const PROBE_TIME = Date.parse('2026-11-28T10:00:00Z');

/** Epoch ms of a Pakistan_Time wall clock (UTC+5). */
const pk = (iso: string): number => Date.parse(`${iso}:00+05:00`);

interface ReminderChain {
  readonly argument: string;
  readonly dueAt: number | null;
  readonly text: string | null;
  readonly when: string | null;
}

/** Route, parse, resolve and format a REMIND body at the Probe time. */
function chainReminder(body: string): ReminderChain {
  const routed = routeCommand(body);
  expect(routed.command).toBe('REMIND');
  const parsed = parseReminder(routed.argument);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return { argument: routed.argument, dueAt: null, text: null, when: null };
  const resolved = resolveDueTime(parsed.expr, PROBE_TIME);
  expect(resolved.ok).toBe(true);
  if (!resolved.ok) return { argument: routed.argument, dueAt: null, text: parsed.text, when: null };
  return {
    argument: routed.argument,
    dueAt: resolved.dueAt,
    text: parsed.text,
    when: formatWhen(resolved.dueAt, routed.language),
  };
}

describe('Probe_Messages that already worked (3.19)', () => {
  it('"yaad dilao kal subah 9 dawai" is due 2026-11-29 09:00 PKT', () => {
    const r = chainReminder('yaad dilao kal subah 9 dawai');
    expect(r.dueAt).toBe(pk('2026-11-29T09:00'));
    expect(r.text).toBe('dawai');
  });

  it('"yaad 10 minute baad chai" is due 2026-11-28 15:10 PKT', () => {
    const r = chainReminder('yaad 10 minute baad chai');
    expect(r.dueAt).toBe(pk('2026-11-28T15:10'));
    expect(r.text).toBe('chai');
  });

  it('"yaad dilao shaam 6 baje dukaan" is due 2026-11-28 18:00 PKT', () => {
    const r = chainReminder('yaad dilao shaam 6 baje dukaan');
    expect(r.dueAt).toBe(pk('2026-11-28T18:00'));
    expect(r.text).toBe('dukaan');
  });

  it('"band karo" is STOP', () => {
    expect(routeCommand('band karo').command).toBe('STOP');
  });

  it('"dukaan kab band hoti hai" is QUESTION (3.14)', () => {
    expect(routeCommand('dukaan kab band hoti hai').command).toBe('QUESTION');
  });

  it('"dhoka aap ka inaam nikla hai pin bhejein" is SCAM', () => {
    expect(routeCommand('dhoka aap ka inaam nikla hai pin bhejein').command).toBe('SCAM');
  });

  it('"madad chahiye" is HELP', () => {
    expect(routeCommand('madad chahiye').command).toBe('HELP');
  });
});

describe('Probe_Messages that failed (gaps 1, 2, 3)', () => {
  it('gap 1: "mujhe yaad dilana 8pm namaz" is REMIND due 2026-11-28 20:00 PKT (1.1, 2.1)', () => {
    const r = chainReminder('mujhe yaad dilana 8pm namaz');
    expect(r.argument).toBe('dilana 8pm namaz');
    expect(r.dueAt).toBe(pk('2026-11-28T20:00'));
    expect(r.text).toBe('namaz');
  });

  it('gap 2: "yaad karao parson doctor" is REMIND due 2026-11-30 09:00 PKT (1.4, 2.6)', () => {
    const r = chainReminder('yaad karao parson doctor');
    expect(r.dueAt).toBe(pk('2026-11-30T09:00'));
    expect(r.text).toBe('doctor');
    expect(r.when).toBe('30 Nov 9:00');
  });

  it('gap 3: "mujhe msg mat bhejo" is STOP and stopKeywordCheck is true (1.5, 2.11)', () => {
    expect(routeCommand('mujhe msg mat bhejo').command).toBe('STOP');
    expect(stopKeywordCheck('mujhe msg mat bhejo')).toBe(true);
  });
});

describe('Extra required cases', () => {
  it('"mujhe madad chahiye" is HELP in Roman Urdu (1.2, 2.2, 2.5)', () => {
    const routed = routeCommand('mujhe madad chahiye');
    expect(routed.command).toBe('HELP');
    expect(routed.argument).toBe('chahiye');
    expect(routed.language).toBe('roman-ur');
  });

  it('"dukaan kab band hoti hai" stays QUESTION (3.14)', () => {
    const routed = routeCommand('dukaan kab band hoti hai');
    expect(routed.command).toBe('QUESTION');
    expect(routed.argument).toBe('dukaan kab band hoti hai');
  });

  it.each(['paise mat bhejo?', 'pin mat bhejo'])('"%s" stays QUESTION and is not a STOP keyword (3.20)', (body) => {
    expect(routeCommand(body).command).toBe('QUESTION');
    expect(stopKeywordCheck(body)).toBe(false);
  });
});

describe('Overlap edges (design.md)', () => {
  it('"zara band karo" is STOP and stopKeywordCheck is true (1.3)', () => {
    expect(routeCommand('zara band karo').command).toBe('STOP');
    expect(stopKeywordCheck('zara band karo')).toBe(true);
  });

  it.each(['Mat bhejein!', 'مت بھیجو 🙏'])('Stop_Phrase-only "%s" is STOP (2.11)', (body) => {
    expect(routeCommand(body).command).toBe('STOP');
  });

  it('"mujhe yaad msg mat bhejo" is STOP: STOP wins over the filler rule', () => {
    expect(routeCommand('mujhe yaad msg mat bhejo').command).toBe('STOP');
  });

  it("parseReminder('karao parson doctor') is clock dayAfter 09:00 (2.6)", () => {
    expect(parseReminder('karao parson doctor')).toEqual({
      ok: true,
      expr: { kind: 'clock', day: 'dayAfter', period: null, hour: 9, minute: 0 },
      text: 'doctor',
    });
  });
});
