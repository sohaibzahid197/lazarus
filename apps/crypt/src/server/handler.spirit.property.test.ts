// Feature: judge-fixes, Property 6: Spirit swap
// For any AI_Command (QUESTION in en / roman-ur / ur, or SCAM with no Scam_Signal)
// and any AI failure (each AI error kind, or no Gemini_Api_Key), the reply never
// shows a Try_Later_Text and shows the Spirit_Rest_Text of the message Language.
// When Gemini answers, the model text passes through with no swap.
import fc from 'fast-check';
import { AI_ERROR_KINDS, detectLanguage, FIXED_TEXTS, LANGUAGES, routeCommand } from '@lazarus/brain';
import { describe, expect, it } from 'vitest';
import { emptySnapshot } from '../protocol/emptySnapshot';
import type { SimulatorResponse } from '../protocol/wire.types';
import { makeHandler, post, type HarnessOptions } from '../test/handlerHarness';
import { CRYPT_PBT_OPTIONS } from '../test/pbt';
import { SPIRIT_REST_TEXT } from './spiritTexts';

const SERVER_TIME = Date.UTC(2026, 0, 1, 9, 0, 0);

/** QUESTION bodies in English, Urdu script and Roman Urdu. */
const QUESTIONS: readonly string[] = [
  'How can I keep tomatoes fresh longer?',
  'When should I sow wheat?',
  'ٹماٹر زیادہ دیر تازہ کیسے رکھوں؟',
  'آج موسم کیسا ہے؟',
  'tamatar zyada dair taza kaise rakhun?',
  'kya aaj barish hogi?',
];
/** SCAM bodies with no Scam_Signal, so the brain asks Gemini for a verdict. */
const SCAMS: readonly string[] = [
  'SCAM Your parcel is held at customs, open this link to release it',
  'دھوکہ آپ کا پارسل کسٹم میں رکا ہے، یہ لنک کھولیں',
  'dhoka aap ka parcel customs mein ruka hai, ye link kholein',
];
const bodyArb = fc.constantFrom(...QUESTIONS, ...SCAMS);

/** Every AI failure of the simulator: each AI error kind, or no key. */
const failureArb: fc.Arbitrary<Omit<HarnessOptions, 'now'>> = fc.oneof(
  fc.constantFrom(...AI_ERROR_KINDS).map((aiError) => ({ aiError })),
  fc.constant({ withKey: false }),
);

/** A short plain model answer: a few lowercase words and a full stop. */
const WORDS = ['keep', 'them', 'cool', 'dry', 'water', 'soil', 'seeds', 'in', 'the', 'shade', 'early', 'morning'];
const aiReplyArb = fc
  .array(fc.constantFrom(...WORDS), { minLength: 3, maxLength: 10 })
  .map((ws) => `${ws.join(' ')}.`);

const ALL_TRY_LATER: readonly string[] = LANGUAGES.map((l) => FIXED_TEXTS[l].tryLater);
const ALL_SPIRIT: readonly string[] = LANGUAGES.map((l) => SPIRIT_REST_TEXT[l]);

async function send(options: HarnessOptions, body: string): Promise<SimulatorResponse> {
  const h = makeHandler(options);
  const res = await post(h.handler, { type: 'message', body, snapshot: emptySnapshot(SERVER_TIME) });
  expect(res.status).toBe(200);
  return res.json as SimulatorResponse;
}

describe('Spirit swap', () => {
  it('bodies are AI_Commands', () => {
    for (const body of [...QUESTIONS, ...SCAMS]) {
      const routed = routeCommand(body);
      const ai = routed.command === 'QUESTION' || (routed.command === 'SCAM' && !routed.argumentMissing);
      expect(ai, body).toBe(true);
    }
  });

  /**
   * **Validates: Requirements 2.1**
   */
  it('Feature: judge-fixes, Property 6: Spirit swap', async () => {
    await fc.assert(
      fc.asyncProperty(bodyArb, failureArb, async (body, failure) => {
        const got = await send({ now: SERVER_TIME, ...failure }, body);
        const texts = got.parts.map((p) => p.text);
        for (const tryLater of ALL_TRY_LATER) expect(texts).not.toContain(tryLater);
        expect(texts).toContain(SPIRIT_REST_TEXT[detectLanguage(body)]);
      }),
      CRYPT_PBT_OPTIONS,
    );
  });

  /**
   * **Validates: Requirements 2.1**
   */
  it('Feature: judge-fixes, Property 6: Spirit swap (no swap when Gemini answers)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...QUESTIONS), aiReplyArb, async (body, aiReply) => {
        const got = await send({ now: SERVER_TIME, aiReply }, body);
        const texts = got.parts.map((p) => p.text);
        expect(got.outcome).toBe('replied');
        for (const spirit of ALL_SPIRIT) expect(texts).not.toContain(spirit);
        for (const tryLater of ALL_TRY_LATER) expect(texts).not.toContain(tryLater);
        expect(texts.join('')).toContain(aiReply);
      }),
      CRYPT_PBT_OPTIONS,
    );
  });
});
