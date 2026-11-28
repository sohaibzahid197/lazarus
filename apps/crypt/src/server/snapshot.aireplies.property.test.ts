// Feature: judge-fixes, Property 1: aiReplies print/parse round trip
// Feature: judge-fixes, Property 2: Bad count rejected
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SESSION_AI_LIMIT } from '../protocol/limits';
import { aiRepliesArb, snapshotAtArb } from '../test/arbitraries/snapshot';
import { CRYPT_PBT_OPTIONS } from '../test/pbt';
import { parseSnapshot } from './snapshot.parse';
import { printSnapshot } from './snapshot.print';
import { SIMULATOR_NUMBER } from './simulatorNumber';

/** An `aiReplies` value the parser must reject, or `undefined` for a missing field. */
const badAiRepliesArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.constant(undefined),
  // Non-integer inside and outside the valid range.
  fc.integer({ min: -5, max: SESSION_AI_LIMIT + 5 }).map((n) => n + 0.5),
  fc.double({ min: -1e6, max: 1e6, noNaN: true }).filter((d) => !Number.isInteger(d)),
  // Negative integers.
  fc.integer({ min: -1_000_000, max: -1 }),
  // Integers above the limit.
  fc.integer({ min: SESSION_AI_LIMIT + 1, max: 1_000_000 }),
  // Not a number at all (JSON-safe).
  fc.constantFrom<unknown>(null, '0', '10', true, false, {}, [], [1]),
);

/** The snapshot with `aiReplies` set to `value`, or removed when `value` is undefined. */
function withAiReplies(snapshot: object, value: unknown): Readonly<Record<string, unknown>> {
  const rest = Object.fromEntries(Object.entries(snapshot).filter(([k]) => k !== 'aiReplies'));
  return value === undefined ? rest : { ...rest, aiReplies: value };
}

describe('Session_Snapshot aiReplies', () => {
  /**
   * **Validates: Requirements 1.2**
   */
  it('Feature: judge-fixes, Property 1: aiReplies print/parse round trip', () => {
    fc.assert(
      fc.property(snapshotAtArb, aiRepliesArb, ({ serverTime, snapshot }, aiReplies) => {
        const first = parseSnapshot(snapshot, serverTime, SIMULATOR_NUMBER);
        if (!first.ok) throw new Error(`valid snapshot rejected: ${first.error}`);
        const printed = printSnapshot(first.state, SIMULATOR_NUMBER, aiReplies);
        // Through JSON, as the snapshot travels to the browser and back.
        const second = parseSnapshot(JSON.parse(JSON.stringify(printed)), serverTime, SIMULATOR_NUMBER);
        expect(second).toEqual({ ok: true, state: first.state, aiReplies });
      }),
      CRYPT_PBT_OPTIONS,
    );
  });

  /**
   * **Validates: Requirements 1.1**
   */
  it('Feature: judge-fixes, Property 2: Bad count rejected', () => {
    fc.assert(
      fc.property(snapshotAtArb, badAiRepliesArb, ({ serverTime, snapshot }, bad) => {
        const value = JSON.parse(JSON.stringify(withAiReplies(snapshot, bad))) as unknown;
        expect(parseSnapshot(value, serverTime, SIMULATOR_NUMBER)).toEqual({ ok: false, error: 'bad-count' });
      }),
      CRYPT_PBT_OPTIONS,
    );
  });
});
