// Feature: roman-urdu-gaps, Property 9: Time_Parser outside C2 is unchanged and the round trip holds
//
// For any REMIND argument that is not a Day_Only reminder (isC2 false),
// parseReminder deep-equals the Legacy snapshot (src/legacy/reminder.parse.legacy.ts).
// Every ok result, Day_Only ones included, passes isValidTimeExpression (task 8.5).
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { parseReminder as parseReminderLegacy } from './legacy/reminder.parse.legacy.js';
import { REMINDER_PBT_OPTIONS, reminderText, timeExpression } from './reminder.arbitraries.js';
import { parseReminder } from './reminder.parse.js';
import { isValidTimeExpression, printTimeExpression } from './reminder.print.js';
import { isC2 } from './roman-urdu-gaps.predicates.js';
import { caseMutate } from './router.arbitraries.js';

function expectLegacy(argument: string): void {
  fc.pre(!isC2(argument));
  expect(parseReminder(argument)).toEqual(parseReminderLegacy(argument));
}

const leadArb = fc.constantFrom('', 'dilao ', 'karao ', 'mujhe ', 'dilao mujhe ', 'at ', 'ko ');
const textArb = fc.oneof(reminderText, fc.constantFrom('doctor', 'dawai', 'namaz', 'ڈاکٹر', 'x'));
const anyDayArb = fc
  .constantFrom('kal', 'کل', 'tomorrow', 'parson', 'parso', 'parsoon', 'parsun', 'پرسوں')
  .chain(caseMutate);
const dayFillerArb = fc.constantFrom('', ' ko', ' at', ' کو');

describe('Property 9: Time_Parser outside C2 is unchanged', () => {
  /** **Validates: Requirements 3.7, 3.9** */
  it('printed Time_Expressions with any text equal Legacy', () => {
    fc.assert(
      fc.property(leadArb, timeExpression, textArb, (lead, e, text) =>
        expectLegacy(`${lead}${printTimeExpression(e)} ${text}`),
      ),
      REMINDER_PBT_OPTIONS,
    );
  });

  /** **Validates: Requirements 3.9** */
  it('arguments with no Day_Word and no time equal Legacy', () => {
    fc.assert(
      fc.property(leadArb, textArb, (lead, text) => expectLegacy(lead + text)),
      REMINDER_PBT_OPTIONS,
    );
  });

  /** **Validates: Requirements 3.6** */
  it('aaj, آج or today with no hour equal Legacy (no-time)', () => {
    fc.assert(
      fc.property(
        leadArb,
        fc.constantFrom('aaj', 'آج', 'today').chain(caseMutate),
        dayFillerArb,
        textArb,
        (lead, day, filler, text) => {
          const argument = `${lead}${day}${filler} ${text}`;
          expectLegacy(argument);
        },
      ),
      REMINDER_PBT_OPTIONS,
    );
  });

  /** **Validates: Requirements 3.8** */
  it('Day_Word before an invalid time-like token equals Legacy', () => {
    const badTimeArb = fc.constantFrom('25', '99', '13:75', '0am', '13pm', '24:00', '1234', '۲۵', '8.99');
    fc.assert(
      fc.property(leadArb, anyDayArb, dayFillerArb, badTimeArb, textArb, (lead, day, f, bad, text) =>
        expectLegacy(`${lead}${day}${f} ${bad} ${text}`),
      ),
      REMINDER_PBT_OPTIONS,
    );
  });

  /** **Validates: Requirements 3.7** */
  it('Day_Word before a Day_Period (with or without a bad hour) equals Legacy', () => {
    const periodArb = fc.constantFrom('subah', 'shaam', 'raat', 'morning', 'evening', 'night', 'صبح', 'شام', 'رات');
    const hourArb = fc.constantFrom('', ' 9', ' 25', ' 6', ' baje');
    fc.assert(
      fc.property(leadArb, anyDayArb, dayFillerArb, periodArb, hourArb, textArb, (lead, d, f, p, h, text) =>
        expectLegacy(`${lead}${d}${f} ${p}${h} ${text}`),
      ),
      REMINDER_PBT_OPTIONS,
    );
  });

  /** Decided edge (tasks.md): a relative duration after a Day_Word stays as today. */
  it('Day_Word before a relative duration equals Legacy', () => {
    const relArb = fc.constantFrom('in 5 minutes', 'in 2 hours', '10 minute baad', '2 ghante baad', '۳ din بعد');
    fc.assert(
      fc.property(leadArb, anyDayArb, dayFillerArb, relArb, textArb, (lead, d, f, rel, text) =>
        expectLegacy(`${lead}${d}${f} ${rel} ${text}`),
      ),
      REMINDER_PBT_OPTIONS,
    );
  });

  it.each([
    ['aaj doctor', 'no-time'],
    ['kal 25 doctor', 'no-time'],
    ['kal shaam 25 x', 'no-time'],
    ['kal in 5 minutes x', 'no-time'],
    ['karao doctor', 'no-time'],
  ] as const)('example %s gives %s, as Legacy', (argument, error) => {
    expect(isC2(argument)).toBe(false);
    expect(parseReminder(argument)).toEqual(parseReminderLegacy(argument));
    expect(parseReminder(argument)).toEqual({ ok: false, error });
  });

  /** **Validates: Requirements 3.10** */
  it('every ok result, Day_Only ones included, passes isValidTimeExpression', () => {
    const printedArb = fc
      .tuple(leadArb, timeExpression, textArb)
      .map(([lead, e, text]) => `${lead}${printTimeExpression(e)} ${text}`);
    const dayOnlyArb = fc
      .tuple(leadArb, anyDayArb, dayFillerArb, textArb)
      .map(([lead, day, filler, text]) => `${lead}${day}${filler} ${text}`);
    const argumentArb = fc.oneof(printedArb, dayOnlyArb, reminderText, fc.string(), fc.string({ unit: 'grapheme' }));
    fc.assert(
      fc.property(argumentArb, (argument) => {
        const result = parseReminder(argument);
        if (result.ok) expect(isValidTimeExpression(result.expr)).toBe(true);
      }),
      REMINDER_PBT_OPTIONS,
    );
  });

  it('isC2 holds for the Day_Only forms the fix changes', () => {
    for (const argument of ['karao parson doctor', 'kal x', 'kal ko doctor', 'kal', 'mujhe kal doctor']) {
      expect(isC2(argument)).toBe(true);
    }
  });
});
