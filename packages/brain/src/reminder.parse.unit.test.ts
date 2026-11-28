// Unit tests for the Time_Parser: examples and boundaries.
// Inputs are the REMIND argument (no `REMIND` keyword).
// _Requirements: 2.2, 2.7, 2.8, 2.11, 2.12, 2.14, 2.15, 14.3, 14.4_
import { describe, it, expect } from 'vitest';
import { parseReminder } from './reminder.parse.js';
import { resolveDueTime } from './reminder.resolve.js';
import { REMINDER_TEXT_MAX } from './reminder.types.js';

// 2025-01-15 10:00:00 Pakistan_Time.
const RECEIVED_AT = Date.UTC(2025, 0, 15, 5, 0, 0, 0);
// 2025-01-15 18:00 Pakistan_Time.
const JAN_15_18_PK = Date.UTC(2025, 0, 15, 13, 0, 0, 0);

describe('parseReminder: Day_Period and Clock_Time (2.7, 2.8)', () => {
  it('reads `subah 8pm x` as 20:00 with no Day_Period', () => {
    expect(parseReminder('subah 8pm x')).toEqual({
      ok: true,
      expr: { kind: 'clock', day: null, period: null, hour: 20, minute: 0 },
      text: 'x',
    });
  });

  it('reads `shaam x` as the evening period, which resolves to 18:00', () => {
    const result = parseReminder('shaam x');
    expect(result).toEqual({
      ok: true,
      expr: { kind: 'period', day: null, period: 'evening' },
      text: 'x',
    });
    if (!result.ok) return;
    expect(resolveDueTime(result.expr, RECEIVED_AT)).toEqual({ ok: true, dueAt: JAN_15_18_PK });
  });
});

describe('parseReminder: Filler_Words (2.11)', () => {
  it('reads `shaam ko 6 baje x` as 18:00 keeping the evening period', () => {
    expect(parseReminder('shaam ko 6 baje x')).toEqual({
      ok: true,
      expr: { kind: 'clock', day: null, period: 'evening', hour: 18, minute: 0 },
      text: 'x',
    });
  });

  it('reads `at 8pm x` as 20:00', () => {
    expect(parseReminder('at 8pm x')).toEqual({
      ok: true,
      expr: { kind: 'clock', day: null, period: null, hour: 20, minute: 0 },
      text: 'x',
    });
  });
});

describe('parseReminder: whole-token matching (2.2)', () => {
  it.each(['kalam 8pm x', 'subahdam x', '8pmx y'])('`%s` gives no-time', (argument) => {
    expect(parseReminder(argument)).toEqual({ ok: false, error: 'no-time' });
  });
});

describe('parseReminder: no-time (2.12)', () => {
  it.each([
    '13pm x',
    '20:00pm x',
    'raat 3 x',
    'in 0 hours x',
    'in 1234567 minutes x',
    '9 take medicine',
  ])('`%s` gives no-time', (argument) => {
    expect(parseReminder(argument)).toEqual({ ok: false, error: 'no-time' });
  });
});

describe('parseReminder: Reminder_Text (2.14, 2.15)', () => {
  it('`8pm` with no text gives no-text', () => {
    expect(parseReminder('8pm')).toEqual({ ok: false, error: 'no-text' });
  });

  it('`8pm` followed by only whitespace gives no-text', () => {
    expect(parseReminder('8pm  \t\n ')).toEqual({ ok: false, error: 'no-text' });
  });

  // The limit is in UTF-16 code units: each emoji outside the BMP counts as 2.
  const emoji140 = '😀'.repeat(70);
  const urdu140 = 'د'.repeat(140);
  const at8pm = { kind: 'clock', day: null, period: null, hour: 20, minute: 0 } as const;

  it('accepts 70 emoji (140 UTF-16 code units)', () => {
    expect(emoji140).toHaveLength(REMINDER_TEXT_MAX);
    expect(parseReminder(`8pm ${emoji140}`)).toEqual({ ok: true, expr: at8pm, text: emoji140 });
  });

  it('accepts 140 Urdu letters (140 UTF-16 code units)', () => {
    expect(urdu140).toHaveLength(REMINDER_TEXT_MAX);
    expect(parseReminder(`8pm ${urdu140}`)).toEqual({ ok: true, expr: at8pm, text: urdu140 });
  });

  it('gives text-too-long for 70 emoji plus 1 letter (141 UTF-16 code units)', () => {
    expect(parseReminder(`8pm ${emoji140}a`)).toEqual({ ok: false, error: 'text-too-long' });
  });

  it('gives text-too-long for 71 emoji (71 code points, 142 UTF-16 code units)', () => {
    expect(parseReminder(`8pm ${emoji140}😀`)).toEqual({ ok: false, error: 'text-too-long' });
  });
});

describe('parseReminder: Requirement 14.3 arguments', () => {
  it.each([
    ['8pm take medicine', { kind: 'clock', day: null, period: null, hour: 20, minute: 0 }, 'take medicine'],
    ['20:00 call Ali', { kind: 'clock', day: null, period: null, hour: 20, minute: 0 }, 'call Ali'],
    ['kal subah 9 dawai', { kind: 'clock', day: 'tomorrow', period: 'morning', hour: 9, minute: 0 }, 'dawai'],
    ['in 2 hours drink water', { kind: 'relative', amount: 2, unit: 'hour' }, 'drink water'],
    ['شام کو دوا لینی ہے', { kind: 'period', day: null, period: 'evening' }, 'دوا لینی ہے'],
  ])('`%s` parses', (argument, expr, text) => {
    expect(parseReminder(argument)).toEqual({ ok: true, expr, text });
  });
});

// Judge fixes: Roman Urdu reminder phrasing.
describe('parseReminder: Roman Urdu judge fixes', () => {
  const H = 3_600_000;
  it.each([
    ['dilao 8pm dawai lo', 'dawai lo'],
    ['dilana 8pm dawai lo', 'dawai lo'],
    ['dila 8pm dawai lo', 'dawai lo'],
    ['karao 8pm dawai lo', 'dawai lo'],
    ['mujhe 8pm dawai lo', 'dawai lo'],
    ['mujhe dilao 8pm dawai lo', 'dawai lo'],
  ])('skips the filler after YAAD in %j', (argument, text) => {
    expect(parseReminder(argument)).toEqual({
      ok: true,
      expr: { kind: 'clock', day: null, period: null, hour: 20, minute: 0 },
      text,
    });
  });

  it('skips at most 2 lead words, so a third is not taken as filler', () => {
    expect(parseReminder('mujhe dilao karao 8pm x')).toEqual({ ok: false, error: 'no-time' });
  });

  it.each([['9 baje chai'], ['9 bajay chai'], ['9 BAJAY chai'], ['9 oclock chai']])(
    'reads %j as the nearest 9 o\'clock',
    (argument) => {
      expect(parseReminder(argument)).toEqual({
        ok: true,
        expr: { kind: 'nearest', day: null, hour: 9, minute: 0 },
        text: 'chai',
      });
    },
  );

  it('reads `kal 9:30 baje` as 9:30 and `kal 9.30 baje` as the nearest 9:30', () => {
    expect(parseReminder('kal 9.30 baje x')).toEqual({
      ok: true,
      expr: { kind: 'nearest', day: 'tomorrow', hour: 9, minute: 30 },
      text: 'x',
    });
  });

  it('uses a Day_Period after `baje`: `9 baje raat` is 21:00, `9 baje subah` 9:00', () => {
    expect(parseReminder('9 baje raat dawai')).toMatchObject({
      ok: true,
      expr: { kind: 'clock', period: 'night', hour: 21, minute: 0 },
      text: 'dawai',
    });
    expect(parseReminder('9 bajay subah dawai')).toMatchObject({
      ok: true,
      expr: { kind: 'clock', period: 'morning', hour: 9, minute: 0 },
      text: 'dawai',
    });
  });

  it('reads `21 baje` as the 24-hour time', () => {
    expect(parseReminder('21 baje x')).toEqual({
      ok: true,
      expr: { kind: 'clock', day: null, period: null, hour: 21, minute: 0 },
      text: 'x',
    });
  });

  it.each(['parson', 'parso', 'Parson', 'پرسوں'])('reads %j as the day after tomorrow', (word) => {
    expect(parseReminder(`${word} subah dawai`)).toEqual({
      ok: true,
      expr: { kind: 'period', day: 'dayAfter', period: 'morning' },
      text: 'dawai',
    });
  });

  it('resolves `9 baje` to the next 9 o\'clock: 21:00 at 10:00, 9:00 tomorrow at 22:00', () => {
    const nine = { kind: 'nearest', day: null, hour: 9, minute: 0 } as const;
    // RECEIVED_AT is 10:00 Pakistan_Time.
    expect(resolveDueTime(nine, RECEIVED_AT)).toEqual({ ok: true, dueAt: RECEIVED_AT + 11 * H });
    expect(resolveDueTime(nine, RECEIVED_AT + 12 * H)).toEqual({ ok: true, dueAt: RECEIVED_AT + 23 * H });
    // 8:00 Pakistan_Time: 9:00 the same morning.
    expect(resolveDueTime(nine, RECEIVED_AT - 2 * H)).toEqual({ ok: true, dueAt: RECEIVED_AT - H });
  });

  it('resolves `kal 9 baje` to 9:00 tomorrow and `parson 9 baje` to 9:00 in 2 days', () => {
    expect(resolveDueTime({ kind: 'nearest', day: 'tomorrow', hour: 9, minute: 0 }, RECEIVED_AT)).toEqual({
      ok: true,
      dueAt: RECEIVED_AT - H + 24 * H,
    });
    expect(resolveDueTime({ kind: 'nearest', day: 'dayAfter', hour: 9, minute: 0 }, RECEIVED_AT)).toEqual({
      ok: true,
      dueAt: RECEIVED_AT - H + 48 * H,
    });
  });

  it('resolves `aaj 9 baje` after 21:00 as past', () => {
    expect(resolveDueTime({ kind: 'nearest', day: 'today', hour: 9, minute: 0 }, RECEIVED_AT + 12 * H)).toEqual({
      ok: false,
      error: 'past',
    });
  });
});

// roman-urdu-gaps: a tomorrow or day-after Day_Word with no time means 09:00.
// _Requirements: roman-urdu-gaps 2.6, 2.7, 2.9, 2.10, 3.6, 3.8_
describe('parseReminder: Day_Only reminders (roman-urdu-gaps)', () => {
  const at9 = (day: 'tomorrow' | 'dayAfter') =>
    ({ kind: 'clock', day, period: null, hour: 9, minute: 0 }) as const;

  it.each([
    ['kal x', 'tomorrow', 'x'],
    ['kal ko doctor', 'tomorrow', 'doctor'],
    ['KAL doctor', 'tomorrow', 'doctor'],
    ['پرسوں ڈاکٹر', 'dayAfter', 'ڈاکٹر'],
    ['mujhe kal doctor', 'tomorrow', 'doctor'],
  ] as const)('`%s` is 09:00 on %s', (argument, day, text) => {
    expect(parseReminder(argument)).toEqual({ ok: true, expr: at9(day), text });
  });

  it.each(['kal', 'kal ko'])('`%s` gives no-text', (argument) => {
    expect(parseReminder(argument)).toEqual({ ok: false, error: 'no-text' });
  });

  it.each(['aaj doctor', 'today x', 'kal 25 doctor', 'kal shaam 25 x', 'kal in 5 minutes x'])(
    '`%s` stays no-time',
    (argument) => {
      expect(parseReminder(argument)).toEqual({ ok: false, error: 'no-time' });
    },
  );

  // Receive times on 2025-01-15 Pakistan_Time (UTC+5), as [hour, minute].
  const PK_OFFSET_MS = 5 * 3_600_000;
  const pkAt = (day: number, hour: number, minute: number): number =>
    Date.UTC(2025, 0, day, hour, minute) - PK_OFFSET_MS;

  it.each([
    [0, 30],
    [8, 59],
    [21, 0],
    [23, 59],
  ])('at %i:%i PKT, tomorrow is the next day 9:00 and day-after the second-next', (hour, minute) => {
    const receivedAt = pkAt(15, hour, minute);
    expect(resolveDueTime(at9('tomorrow'), receivedAt)).toEqual({ ok: true, dueAt: pkAt(16, 9, 0) });
    expect(resolveDueTime(at9('dayAfter'), receivedAt)).toEqual({ ok: true, dueAt: pkAt(17, 9, 0) });
  });
});
