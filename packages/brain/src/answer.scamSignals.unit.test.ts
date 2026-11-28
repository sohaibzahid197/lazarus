// Judge fix: PIN/OTP/password, prize and urgent-payment messages are LIKELY SCAM without a model call.
import { describe, expect, it } from 'vitest';
import { createMemoryCache } from './answer.cache.js';
import { createMockClient } from './ai.mock.js';
import { detectScamSignal } from './answer.scamSignals.js';
import { checkScam } from './answer.service.js';
import { FIXED_TEXTS } from './answer.texts.js';
import { LANGUAGES } from './router.types.js';

describe('detectScamSignal', () => {
  it.each([
    ['You WON a prize, send your PIN to claim it', 'credentials'],
    ['Share the OTP we sent you', 'credentials'],
    ['Enter your password at this link', 'credentials'],
    ['apna khufia code bhejein', 'credentials'],
    ['اپنا پن بتائیں', 'credentials'],
    ['Congratulations, you won a lucky draw', 'prize'],
    ['Aap ka inaam nikla hai', 'prize'],
    ['آپ کا انعام نکلا ہے', 'prize'],
    ['Pay the fee immediately or your account closes', 'urgent-payment'],
    ['foran 500 rupay jama karwayein, raqam bhejein', 'urgent-payment'],
    ['فوراً رقم بھیجیں', 'urgent-payment'],
  ])('%j is %s', (text, signal) => {
    expect(detectScamSignal(text)).toBe(signal);
  });

  it.each([
    'Your parcel arrives today',
    'Pin the poster on the wall',
    'Meeting at 5, please pay attention',
    'Punjab mein barish',
    'I will pay you back next week',
    'spinning class tomorrow',
  ])('%j has no signal', (text) => {
    expect(detectScamSignal(text)).toBeNull();
  });

  it('matches "pin" as a whole word only', () => {
    expect(detectScamSignal('spinach and pinewood')).toBeNull();
    expect(detectScamSignal('your PIN:')).toBe('credentials');
  });
});

describe('checkScam forces LIKELY SCAM on a signal', () => {
  for (const language of LANGUAGES) {
    it(`uses the ${language} label and the signal Reason, with no model call`, async () => {
      const client = createMockClient([{ text: 'SAFE: looks fine' }]);
      const reply = await checkScam({ client, cache: createMemoryCache(), clock: () => 0, secrets: [] }, 'You won a prize, send your PIN', language);
      const texts = FIXED_TEXTS[language];
      expect(reply).toBe(`${texts.scamWord.SCAM}: ${texts.scamSignal.credentials}`);
      expect(client.calls).toHaveLength(0);
    });
  }

  it('the forced reply fits one SMS in every Language', async () => {
    for (const language of LANGUAGES) {
      for (const signal of ['credentials', 'prize', 'urgent-payment'] as const) {
        const text = `${FIXED_TEXTS[language].scamWord.SCAM}: ${FIXED_TEXTS[language].scamSignal[signal]}`;
        const { splitSms } = await import('./sms.js');
        expect(splitSms(text), `${language} ${signal}`).toEqual([text]);
      }
    }
  });
});
