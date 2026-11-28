// Unit tests for the Scam_Parser and Scam_Printer (judge fixes: one verdict
// label, any model format, never the raw model text).
import { describe, expect, it } from 'vitest';
import { parseScam, printScam } from './answer.scam.js';
import { FIXED_TEXTS, MAX_REASON_CODE_POINTS } from './answer.texts.js';
import type { ScamVerdict } from './answer.types.js';
import { LANGUAGES } from './router.types.js';

const VERDICTS: readonly ScamVerdict[] = ['SCAM', 'SAFE', 'UNSURE'];

describe('printScam', () => {
  it('uses exactly the labels LIKELY SCAM, LOOKS SAFE and UNSURE in English', () => {
    expect(printScam({ verdict: 'SCAM', reason: 'x' }, 'en')).toBe('LIKELY SCAM: x');
    expect(printScam({ verdict: 'SAFE', reason: 'x' }, 'en')).toBe('LOOKS SAFE: x');
    expect(printScam({ verdict: 'UNSURE', reason: 'x' }, 'en')).toBe('UNSURE: x');
  });
  it('uses the Roman Urdu and Urdu labels', () => {
    expect(printScam({ verdict: 'SCAM', reason: 'x' }, 'roman-ur')).toBe('DHOKA LAGTA HAI: x');
    expect(printScam({ verdict: 'SAFE', reason: 'x' }, 'roman-ur')).toBe('THEEK LAGTA HAI: x');
    expect(printScam({ verdict: 'UNSURE', reason: 'x' }, 'roman-ur')).toBe('YAQEEN NAHI: x');
    expect(printScam({ verdict: 'SCAM', reason: 'x' }, 'ur')).toBe('دھوکہ لگتا ہے: x');
  });
});

describe('parseScam', () => {
  for (const language of LANGUAGES) {
    for (const verdict of VERDICTS) {
      it(`parses the printed ${verdict} line in ${language} back to the same result`, () => {
        const r = { verdict, reason: 'It asks for money first.' };
        expect(parseScam(printScam(r, language), language)).toEqual(r);
      });
      it(`uses the fixed ${language} Reason for ${verdict} when the Reason is blank`, () => {
        const word = FIXED_TEXTS[language].scamWord[verdict];
        expect(parseScam(`${word}:   `, language)).toEqual({ verdict, reason: FIXED_TEXTS[language].scamReason[verdict] });
      });
    }
    it(`returns UNSURE with the unparseable Reason for blank output in ${language}`, () => {
      expect(parseScam('  \n\t', language)).toEqual({ verdict: 'UNSURE', reason: FIXED_TEXTS[language].scamReason.unparseable });
    });
  }

  it('the judge bug: "VERDICT: SCAM" is LIKELY SCAM, not "UNSURE: SCAM"', () => {
    const r = parseScam('VERDICT: SCAM\nReason: It asks for your PIN.', 'en');
    expect(r).toEqual({ verdict: 'SCAM', reason: 'It asks for your PIN.' });
    expect(printScam(r, 'en')).toBe('LIKELY SCAM: It asks for your PIN.');
  });

  it.each([
    ['SCAM: asks for a fee', 'SCAM', 'asks for a fee'],
    ['scam - asks for a fee', 'SCAM', 'asks for a fee'],
    ['Likely scam — asks for a fee', 'SCAM', 'asks for a fee'],
    ['Verdict: LIKELY SCAM. Reason: asks for a fee', 'SCAM', 'asks for a fee'],
    ['Verdict - Not a scam: a normal reminder', 'SAFE', 'a normal reminder'],
    ['LOOKS SAFE: a normal reminder', 'SAFE', 'a normal reminder'],
    ['Unsure: no clear signs', 'UNSURE', 'no clear signs'],
    ['UNSURE: SCAM: asks for a fee', 'UNSURE', 'asks for a fee'],
    ['DHOKA LAGTA HAI: paise maang raha hai', 'SCAM', 'paise maang raha hai'],
    ['دھوکہ: پیسے مانگ رہا ہے', 'SCAM', 'پیسے مانگ رہا ہے'],
  ])('reads %j as %s with Reason %j', (output, verdict, reason) => {
    expect(parseScam(output, 'en')).toEqual({ verdict, reason });
  });

  it('strips a label the model repeated at the start of the Reason', () => {
    expect(parseScam('SCAM: Likely scam. It asks for money.', 'en')).toEqual({ verdict: 'SCAM', reason: 'It asks for money.' });
  });

  it('a Reason that is only a label gives the fixed Reason', () => {
    expect(parseScam('Verdict: SCAM\nSCAM', 'en')).toEqual({ verdict: 'SCAM', reason: FIXED_TEXTS.en.scamReason.SCAM });
  });

  it.each([
    ['{"verdict":"SCAM","reason":"It asks for your OTP."}', 'SCAM', 'It asks for your OTP.'],
    ['Here you go: {"Verdict": "likely scam", "Explanation": "Unknown sender asks for a fee."}', 'SCAM', 'Unknown sender asks for a fee.'],
    ['```json\n{"label":"SAFE","reason":"A normal bank notice."}\n```', 'SAFE', 'A normal bank notice.'],
    ['{"verdict":"maybe","reason":"Hard to tell."}', 'UNSURE', 'Hard to tell.'],
  ])('reads JSON output %j', (output, verdict, reason) => {
    expect(parseScam(output, 'en')).toEqual({ verdict, reason });
  });

  it('JSON with no reason gives the fixed Reason', () => {
    expect(parseScam('{"verdict":"SAFE"}', 'en')).toEqual({ verdict: 'SAFE', reason: FIXED_TEXTS.en.scamReason.SAFE });
  });

  it.each(['I think this could be fine', 'Sure! Here is my analysis of the message', '{not json', 'maybe: hmm'])(
    'never echoes model text with no verdict: %j',
    (output) => {
      expect(parseScam(output, 'en')).toEqual({ verdict: 'UNSURE', reason: FIXED_TEXTS.en.scamReason.unparseable });
    },
  );

  it('does not read "Safe to say" as a verdict (a label needs a separator)', () => {
    expect(parseScam('Safe to say this is fine', 'en').reason).toBe(FIXED_TEXTS.en.scamReason.unparseable);
  });

  it('finds the verdict on one of the first 3 lines', () => {
    expect(parseScam('Okay.\nVerdict: SAFE\nA normal message.', 'en')).toEqual({ verdict: 'SAFE', reason: 'A normal message.' });
  });

  it('caps the Reason to 120 code points', () => {
    const r = parseScam(`SCAM: ${'a'.repeat(300)}`, 'en');
    expect(Array.from(r.reason).length).toBeLessThanOrEqual(MAX_REASON_CODE_POINTS);
  });
});
