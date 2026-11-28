// Feature: roman-urdu-gaps, Property 2: Day_Only reminder resolves to 09:00 PKT on the right day
// A tomorrow or day-after Day_Word with no time after it (and an optional
// Filler_Word) is `clock` 09:00 on that day. Receive times are explicit
// integers over the range of the resolver properties, biased towards the
// 00:00–08:59 and 21:00–23:59 Pakistan_Time windows.
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { parseReminder } from './reminder.parse.js';
import { resolveDueTime } from './reminder.resolve.js';
import { DAY_MS, formatWhen, pkDayStart } from './reminder.clock.js';
import { PK_OFFSET_MS, type DayWord } from './reminder.types.js';
import { languageArb } from './gateway.arbitraries.js';
import { REMINDER_PBT_OPTIONS, printableReminderText, receiveTime } from './reminder.arbitraries.js';

const MAX_RECEIVE_TIME = 4_102_444_800_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

const DAY_ONLY_WORDS: Readonly<Record<'tomorrow' | 'dayAfter', readonly string[]>> = {
  tomorrow: ['kal', 'کل', 'tomorrow'],
  dayAfter: ['parson', 'parso', 'parsoon', 'parsun', 'پرسوں'],
};
const SHIFT: Readonly<Record<'tomorrow' | 'dayAfter', number>> = { tomorrow: 1, dayAfter: 2 };

/** Each Latin letter upper- or lowercase at random; Urdu script is unchanged. */
const randomCase = (word: string): fc.Arbitrary<string> =>
  fc
    .array(fc.boolean(), { minLength: word.length, maxLength: word.length })
    .map((ups) => [...word].map((ch, k) => (ups[k] === true ? ch.toUpperCase() : ch)).join(''));

const dayAndWord: fc.Arbitrary<readonly [Extract<DayWord, 'tomorrow' | 'dayAfter'>, string]> = fc
  .constantFrom<'tomorrow' | 'dayAfter'>('tomorrow', 'dayAfter')
  .chain((day) =>
    fc.constantFrom(...DAY_ONLY_WORDS[day]).chain(randomCase).map((w) => [day, w] as const),
  );

const filler: fc.Arbitrary<string | null> = fc.oneof(
  fc.constant(null),
  fc.constantFrom('ko', 'at').chain(randomCase),
  fc.constant('کو'),
);

/**
 * A Reminder_Text whose first token is not time-like, not a Day_Period and
 * not a Filler_Word (printableReminderText), and that does not start a
 * relative duration: `in N unit` needs a first token `in`, and `N unit baad`
 * needs a digit-led first token, which is already excluded.
 */
const dayOnlyText: fc.Arbitrary<string> = printableReminderText.filter(
  (text) => (text.split(/[ \t\n]+/)[0] ?? '').toLowerCase() !== 'in',
);

/** Minute of a Pakistan_Time day in 00:00–08:59 or 21:00–23:59. */
const edgeMinute: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 8 * 60 + 59 }),
  fc.integer({ min: 21 * 60, max: 23 * 60 + 59 }),
  fc.constantFrom(0, 30, 8 * 60 + 59, 21 * 60, 23 * 60 + 59),
);

/** Receive times at a chosen Pakistan_Time minute-of-day, within the resolver range. */
const edgeReceiveTime: fc.Arbitrary<number> = fc
  .tuple(
    fc.integer({ min: 0, max: Math.floor(MAX_RECEIVE_TIME / DAY_MS) }),
    edgeMinute,
    fc.integer({ min: 0, max: MINUTE_MS - 1 }),
  )
  .map(([d, m, ms]) => d * DAY_MS - PK_OFFSET_MS + m * MINUTE_MS + ms)
  .filter((t) => t >= 0 && t <= MAX_RECEIVE_TIME);

const anyReceiveTime: fc.Arbitrary<number> = fc.oneof(
  { arbitrary: edgeReceiveTime, weight: 3 },
  { arbitrary: receiveTime, weight: 1 },
);

describe('Day_Only reminders', () => {
  // Feature: roman-urdu-gaps, Property 2: Day_Only reminder resolves to 09:00 PKT on the right day
  // **Validates: Requirements 2.6, 2.7, 2.8, 2.9, 2.10**
  it('a tomorrow or day-after Day_Word with no time resolves to 09:00 PKT on that day', () => {
    fc.assert(
      fc.property(
        anyReceiveTime,
        dayAndWord,
        filler,
        dayOnlyText,
        languageArb,
        (t, [day, word], fill, text, language) => {
          const lead = fill === null ? word : `${word} ${fill}`;
          const parsed = parseReminder(`${lead} ${text}`);
          expect(parsed).toEqual({
            ok: true,
            expr: { kind: 'clock', day, period: null, hour: 9, minute: 0 },
            text,
          });
          if (!parsed.ok) return;
          const expected = pkDayStart(t) + SHIFT[day] * DAY_MS + 9 * HOUR_MS;
          const r = resolveDueTime(parsed.expr, t);
          expect(r).toEqual({ ok: true, dueAt: expected });
          if (!r.ok) return;
          expect(formatWhen(r.dueAt, language).endsWith(' 9:00')).toBe(true);
          expect(parseReminder(lead)).toEqual({ ok: false, error: 'no-text' });
        },
      ),
      REMINDER_PBT_OPTIONS,
    );
  });
});
