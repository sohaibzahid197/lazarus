// Feature: judge-fixes, Property 3: Session counter model
// Feature: judge-fixes, Property 4: Limit gate makes no AI call
// Feature: judge-fixes, Property 5: Deliver preserves count
import fc from 'fast-check';
import { AI_ERROR_KINDS, routeCommand, type AiErrorKind } from '@lazarus/brain';
import { describe, expect, it } from 'vitest';
import { emptySnapshot } from '../protocol/emptySnapshot';
import { SESSION_AI_LIMIT } from '../protocol/limits';
import type { SessionSnapshot } from '../protocol/snapshot.types';
import type { SimulatorResponse } from '../protocol/wire.types';
import { snapshotAtArb } from '../test/arbitraries/snapshot';
import { makeHandler, post, type HarnessOptions } from '../test/handlerHarness';
import { CRYPT_PBT_OPTIONS } from '../test/pbt';
import { sanitizeSnapshot } from './sanitize';
/** 2026-01-01 00:00 UTC, the start of every walk. */
const START = 1_767_225_600_000;
/** Property-based walks post many requests per run. */
const WALK_TIMEOUT_MS = 60_000;
/** QUESTION bodies in English, Urdu script and Roman Urdu. */
const QUESTIONS: readonly string[] = [
  'How can I keep tomatoes fresh longer?',
  'آج موسم کیسا ہے؟',
  'kya aaj barish hogi?',
  'mujhe batao gandum kab boni chahiye',
];
/** SCAM with an argument: ordinary text, and forced LIKELY SCAM signals (PIN/OTP/password, prize, urgent payment). */
const SCAMS_WITH_TEXT: readonly string[] = [
  'SCAM Your parcel is held at customs, open this link to release it',
  'SCAM Send me your OTP to verify your account',
  'SCAM You won a prize, send your PIN to claim it',
  'SCAM Urgent: pay 5000 rupees now or your account closes',
];
/** Commands that never use a Gemini reply. */
const NON_AI: readonly string[] = ['HELP', 'SCAM', 'LIST', 'REMIND in 5 minutes drink water', 'REMIND tomorrow 9am call mother'];
const AI_BODIES: readonly string[] = [...QUESTIONS, ...SCAMS_WITH_TEXT];
/** A body of the walk, weighted so STOP/START happen but do not dominate. */
const walkBodyArb: fc.Arbitrary<string> = fc.oneof(
  { weight: 5, arbitrary: fc.constantFrom(...AI_BODIES) },
  { weight: 4, arbitrary: fc.constantFrom(...NON_AI) },
  { weight: 1, arbitrary: fc.constant('STOP') },
  { weight: 1, arbitrary: fc.constant('START') },
);
/** The fake AI of one run: a reply, an AI error (try-later, swapped to spirit text), or no key. */
type AiMode = { readonly kind: 'reply' } | { readonly kind: 'error'; readonly error: AiErrorKind } | { readonly kind: 'no-key' };
const aiModeArb: fc.Arbitrary<AiMode> = fc.oneof(
  fc.constant<AiMode>({ kind: 'reply' }),
  fc.constantFrom(...AI_ERROR_KINDS).map((error): AiMode => ({ kind: 'error', error })),
  fc.constant<AiMode>({ kind: 'no-key' }),
);
function harnessFor(mode: AiMode, now: number | (() => number)): HarnessOptions {
  if (mode.kind === 'error') return { now, aiError: mode.error };
  if (mode.kind === 'no-key') return { now, withKey: false };
  return { now };
}
/** AI_Command (Glossary), from the brain router: QUESTION, or SCAM with an argument. */
function isAiCommand(body: string): boolean {
  const routed = routeCommand(body);
  return routed.command === 'QUESTION' || (routed.command === 'SCAM' && !routed.argumentMissing);
}
/** Reference model state: the Gemini replies used and whether the number is opted out. */
interface Model {
  readonly aiReplies: number;
  readonly stopped: boolean;
}
interface StepExpectation {
  readonly next: Model;
  /** Whether the message used a Gemini reply (the response must then be `replied`). */
  readonly counted: boolean;
  readonly sessionLimit: boolean;
}
function modelStep(model: Model, body: string): StepExpectation {
  const command = routeCommand(body).command;
  const ai = isAiCommand(body) && !model.stopped;
  const limited = ai && model.aiReplies >= SESSION_AI_LIMIT;
  const counted = ai && !limited;
  const stopped = command === 'STOP' ? true : command === 'START' ? false : model.stopped;
  return { next: { aiReplies: model.aiReplies + (counted ? 1 : 0), stopped }, counted, sessionLimit: limited };
}
const stepsArb = fc.array(
  fc.record({ body: walkBodyArb, gapMs: fc.integer({ min: 1_000, max: 120_000 }) }),
  { minLength: 1, maxLength: SESSION_AI_LIMIT + 8 },
);
describe('Session counter, limit gate and deliver', () => {
  /**
   * **Validates: Requirements 1.4, 1.5, 1.7**
   */
  it(
    'Feature: judge-fixes, Property 3: Session counter model',
    async () => {
      await fc.assert(
        fc.asyncProperty(stepsArb, aiModeArb, async (steps, mode) => {
          let t = START;
          const h = makeHandler(harnessFor(mode, () => t));
          let snapshot: SessionSnapshot = emptySnapshot(t);
          let model: Model = { aiReplies: 0, stopped: false };
          for (const { body, gapMs } of steps) {
            t += gapMs;
            const res = await post(h.handler, { type: 'message', body, snapshot });
            expect(res.status).toBe(200);
            const got = res.json as SimulatorResponse;
            const want = modelStep(model, body);
            if (want.counted) expect(got.outcome).toBe('replied');
            expect(got.sessionLimit).toBe(want.sessionLimit);
            expect(got.snapshot.aiReplies).toBe(want.next.aiReplies);
            expect(got.snapshot.stopped).toBe(want.next.stopped);
            expect(got.repliesLeft).toBe(SESSION_AI_LIMIT - got.snapshot.aiReplies);
            model = want.next;
            snapshot = got.snapshot;
          }
        }),
        CRYPT_PBT_OPTIONS,
      );
    },
    WALK_TIMEOUT_MS,
  );
  /**
   * **Validates: Requirements 1.3**
   */
  it(
    'Feature: judge-fixes, Property 4: Limit gate makes no AI call',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          snapshotAtArb,
          fc.oneof(fc.constantFrom(...AI_BODIES), fc.constantFrom(...NON_AI)),
          async ({ serverTime, snapshot: raw }, body) => {
            const snapshot: SessionSnapshot = { ...raw, stopped: false, aiReplies: SESSION_AI_LIMIT };
            const h = makeHandler({ now: serverTime });
            const res = await post(h.handler, { type: 'message', body, snapshot });
            expect(res.status).toBe(200);
            const got = res.json as SimulatorResponse;
            // Neither the AI command nor a free command reaches Gemini at the limit.
            expect(h.client?.calls ?? []).toHaveLength(0);
            expect(got.snapshot.aiReplies).toBe(SESSION_AI_LIMIT);
            expect(got.repliesLeft).toBe(0);
            if (isAiCommand(body)) {
              expect(got.parts).toHaveLength(0);
              expect(got.outcome).toBeNull();
              expect(got.sessionLimit).toBe(true);
              // The snapshot as it came in, after the usual privacy sanitizing of reminder texts.
              expect(got.snapshot).toEqual(sanitizeSnapshot(snapshot, h.ai.secrets));
            } else {
              // Commands stay free: handled by the brain, never refused by the session limit.
              expect(got.sessionLimit).toBe(false);
              expect(got.outcome).not.toBeNull();
            }
          },
        ),
        CRYPT_PBT_OPTIONS,
      );
    },
    WALK_TIMEOUT_MS,
  );
  /**
   * **Validates: Requirements 1.6**
   */
  it('Feature: judge-fixes, Property 5: Deliver preserves count', async () => {
    const caseArb = snapshotAtArb.chain(({ serverTime, snapshot }) => {
      const ids = snapshot.reminders.map((r) => r.id);
      const other = fc.string({ minLength: 1, maxLength: 64 });
      const reminderId = ids.length === 0 ? other : fc.oneof(fc.constantFrom(...ids), other);
      return fc.record({ serverTime: fc.constant(serverTime), snapshot: fc.constant(snapshot), reminderId });
    });
    await fc.assert(
      fc.asyncProperty(caseArb, async ({ serverTime, snapshot, reminderId }) => {
        const h = makeHandler({ now: serverTime });
        const res = await post(h.handler, { type: 'deliver', reminderId, snapshot });
        expect(res.status).toBe(200);
        const got = res.json as SimulatorResponse;
        expect(got.snapshot.aiReplies).toBe(snapshot.aiReplies);
        expect(got.repliesLeft).toBe(SESSION_AI_LIMIT - snapshot.aiReplies);
        expect(h.client?.calls ?? []).toHaveLength(0);
      }),
      CRYPT_PBT_OPTIONS,
    );
  });
});
