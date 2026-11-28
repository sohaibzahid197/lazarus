// Try_Later_Text examples for the Simulator_Route (Requirements 9.3, 9.4, 18.5;
// judge fixes Requirements 1.4, 1.7, 2.1). A QUESTION and a SCAM in English,
// Urdu script and Roman Urdu, where the brain answers with the Try_Later_Text,
// get the in-character Spirit_Rest_Text of that Language with HTTP status 200,
// once with no Gemini_Api_Key and once for each AI error kind of the mock
// AiClient. The plain Try_Later_Text never reaches the web simulator.
import {
  AI_ERROR_KINDS,
  detectLanguage,
  FIXED_TEXTS,
  routeCommand,
  type AiErrorKind,
  type Command,
  type Language,
} from '@lazarus/brain';
import { describe, expect, it } from 'vitest';
import { emptySnapshot } from '../protocol/emptySnapshot';
import { SESSION_AI_LIMIT } from '../protocol/limits';
import { isSimulatorResponse } from '../protocol/response.check';
import { makeHandler, post, type HarnessOptions } from '../test/handlerHarness';
import { SPIRIT_REST_TEXT } from './spiritTexts';

const SERVER_TIME = Date.UTC(2026, 0, 1, 9, 0, 0);

interface Example {
  readonly language: Language;
  readonly command: Extract<Command, 'QUESTION' | 'SCAM'>;
  readonly body: string;
}

// The SCAM bodies carry no Scam_Signal, so the brain asks Gemini for a verdict.
// A body with a Scam_Signal gets a forced LIKELY SCAM with no model call (see FORCED below).
const EXAMPLES: readonly Example[] = [
  { language: 'en', command: 'QUESTION', body: 'How can I keep tomatoes fresh longer?' },
  { language: 'en', command: 'SCAM', body: 'SCAM Your parcel is held at customs, open this link to release it' },
  { language: 'ur', command: 'QUESTION', body: 'ٹماٹر زیادہ دیر تازہ کیسے رکھوں؟' },
  { language: 'ur', command: 'SCAM', body: 'دھوکہ آپ کا پارسل کسٹم میں رکا ہے، یہ لنک کھولیں' },
  { language: 'roman-ur', command: 'QUESTION', body: 'tamatar zyada dair taza kaise rakhun?' },
  { language: 'roman-ur', command: 'SCAM', body: 'dhoka aap ka parcel customs mein ruka hai, ye link kholein' },
];

/** SCAM bodies with a Scam_Signal: a forced LIKELY SCAM, never the Try_Later_Text. */
const FORCED: readonly Example[] = [
  { language: 'en', command: 'SCAM', body: 'SCAM You won a prize, send your PIN to claim it' },
  { language: 'ur', command: 'SCAM', body: 'دھوکہ آپ نے انعام جیتا ہے، اپنا پن بھیجیں' },
  { language: 'roman-ur', command: 'SCAM', body: 'dhoka aap ne inaam jeeta hai, apna pin bhejein' },
];

interface Mode {
  readonly name: string;
  readonly options: Omit<HarnessOptions, 'now'>;
  /** Whether the mock AiClient is expected to be called. */
  readonly callsAi: boolean;
}

const MODES: readonly Mode[] = [
  { name: 'no GEMINI_API_KEY', options: { withKey: false }, callsAi: false },
  ...AI_ERROR_KINDS.map(
    (kind: AiErrorKind): Mode => ({ name: `AI error ${kind}`, options: { aiError: kind }, callsAi: true }),
  ),
];

describe('Simulator_Route Try_Later_Text becomes the Spirit_Rest_Text', () => {
  it('example bodies route to the intended Command and Language', () => {
    for (const ex of [...EXAMPLES, ...FORCED]) {
      expect(routeCommand(ex.body).command, ex.body).toBe(ex.command);
      expect(detectLanguage(ex.body), ex.body).toBe(ex.language);
    }
  });

  for (const mode of MODES) {
    describe(mode.name, () => {
      it.each(EXAMPLES)('$command in $language gets the Spirit_Rest_Text', async (ex) => {
        const h = makeHandler({ now: SERVER_TIME, ...mode.options });
        const res = await post(h.handler, { type: 'message', body: ex.body, snapshot: emptySnapshot(SERVER_TIME) });

        expect(res.status).toBe(200);
        expect(isSimulatorResponse(res.json)).toBe(true);
        if (!isSimulatorResponse(res.json)) return;
        const r = res.json;
        const tryLater = FIXED_TEXTS[ex.language].tryLater;

        expect(r.kind).toBe('message');
        expect(r.command).toBe(ex.command);
        expect(r.language).toBe(ex.language);
        expect(r.outcome).toBe('replied');
        const texts = r.parts.map((p) => p.text);
        expect(texts).toStrictEqual([SPIRIT_REST_TEXT[ex.language]]);
        expect(texts).not.toContain(tryLater);
        expect(r.encoding).toBe(ex.language === 'ur' ? 'UCS-2' : 'GSM-7');
        // A `replied` AI_Command uses one Gemini reply of the session, even when Gemini failed (1.4, 1.7).
        expect(r.snapshot.aiReplies).toBe(1);
        expect(r.repliesLeft).toBe(SESSION_AI_LIMIT - 1);
        expect(r.sessionLimit).toBe(false);
        expect(r.serverTime).toBe(SERVER_TIME);

        if (mode.callsAi) {
          expect(h.client?.calls.length ?? 0).toBeGreaterThanOrEqual(1);
        } else {
          // No key: no AiClient exists and no request goes to Gemini (9.3).
          expect(h.client).toBeNull();
          expect(h.ai.answer).toBeNull();
        }
      });
    });
  }

  describe('forced LIKELY SCAM while Gemini fails', () => {
    it.each(FORCED)('SCAM in $language gets the verdict, no AI call, and still uses a Gemini reply', async (ex) => {
      const h = makeHandler({ now: SERVER_TIME, aiError: 'quota' });
      const res = await post(h.handler, { type: 'message', body: ex.body, snapshot: emptySnapshot(SERVER_TIME) });
      expect(res.status).toBe(200);
      expect(isSimulatorResponse(res.json)).toBe(true);
      if (!isSimulatorResponse(res.json)) return;
      const texts = res.json.parts.map((p) => p.text);
      expect(res.json.outcome).toBe('replied');
      expect(texts.length).toBeGreaterThanOrEqual(1);
      expect(texts).not.toContain(FIXED_TEXTS[ex.language].tryLater);
      expect(texts).not.toContain(SPIRIT_REST_TEXT[ex.language]);
      expect(h.client?.calls ?? []).toHaveLength(0);
      // Requirement 1.4: forced LIKELY SCAM replies count too.
      expect(res.json.snapshot.aiReplies).toBe(1);
      expect(res.json.repliesLeft).toBe(SESSION_AI_LIMIT - 1);
    });
  });
});
