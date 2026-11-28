// Feature: crypt-ouija-simulator, Property 29: Replies_Left equals the session formula
// Judge fix: Replies_Left no longer follows the brain's rate window and
// Daily_Send_Cap. It is SESSION_AI_LIMIT minus the Gemini replies the session
// used (Requirement 1.7).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SESSION_AI_LIMIT } from '../protocol/limits';
import type { SimulatorResponse } from '../protocol/wire.types';
import { aiReplyArb, messageBodyArb } from '../test/arbitraries/request';
import { snapshotAtArb } from '../test/arbitraries/snapshot';
import { makeHandler, post } from '../test/handlerHarness';
import { CRYPT_PBT_OPTIONS } from '../test/pbt';
describe('Replies_Left equals the session formula', () => {
  /**
   * **Validates: Requirements 1.7**
   */
  it('Feature: crypt-ouija-simulator, Property 29: Replies_Left equals the session formula', async () => {
    await fc.assert(
      fc.asyncProperty(
        snapshotAtArb,
        messageBodyArb,
        aiReplyArb,
        fc.boolean(),
        async ({ serverTime, snapshot }, body, aiReply, withKey) => {
          const h = makeHandler({ now: serverTime, aiReply, withKey });
          const res = await post(h.handler, { type: 'message', body, snapshot });
          expect(res.status).toBe(200);
          const got = res.json as SimulatorResponse;
          expect(got.serverTime).toBe(serverTime);
          expect(Number.isInteger(got.repliesLeft)).toBe(true);
          expect(got.repliesLeft).toBeGreaterThanOrEqual(0);
          expect(got.repliesLeft).toBeLessThanOrEqual(SESSION_AI_LIMIT);
          expect(got.repliesLeft).toBe(SESSION_AI_LIMIT - got.snapshot.aiReplies);
          expect(got.repliesLeft === 0).toBe(got.snapshot.aiReplies === SESSION_AI_LIMIT);
          // The count never goes down and rises by at most one Gemini reply per message.
          expect(got.snapshot.aiReplies - snapshot.aiReplies).toBeGreaterThanOrEqual(0);
          expect(got.snapshot.aiReplies - snapshot.aiReplies).toBeLessThanOrEqual(1);
        },
      ),
      CRYPT_PBT_OPTIONS,
    );
  });
});
