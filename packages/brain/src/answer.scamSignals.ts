// Scam_Signal check (judge fix): a forwarded message that asks for a PIN, OTP
// or password, promises a prize, or presses for urgent payment is LIKELY SCAM
// with no model call. Pure. Latin words match as whole words in lower case;
// Urdu-script words match as whole words between spaces and punctuation.
import { normalizeMessage } from './normalize.js';

export type ScamSignal = 'credentials' | 'prize' | 'urgent-payment';

// `pin` alone also means a drawing pin, so it counts only in a phrase.
const CREDENTIALS = [
  'otp', 'password', 'passwords', 'passcode', 'cvv', 'mpin', 'tpin',
  'your pin', 'my pin', 'the pin', 'pin code', 'pin number', 'atm pin', 'send pin', 'share pin', 'enter pin',
  'apna pin', 'pin bhejein', 'pin batayein', 'pin bataein', 'pin share',
  'verification code', 'security code', 'khufia code',
  'اپنا پن', 'پن کوڈ', 'پن نمبر', 'پن بتائیں', 'پن بھیجیں', 'پاس ورڈ', 'او ٹی پی', 'خفیہ کوڈ',
];
const PRIZE = [
  'prize', 'prizes', 'lottery', 'jackpot', 'lucky draw', 'you have won', 'you won', 'winner',
  'inaam', 'inam', 'qura andazi', 'انعام', 'لاٹری', 'قرعہ اندازی',
];
const URGENCY = [
  'urgent', 'urgently', 'immediately', 'right now', 'within 24 hours', 'today only', 'asap',
  'foran', 'fori', 'jaldi', 'turant', 'فوراً', 'فورا', 'فوری', 'جلدی',
];
const PAYMENT = [
  'pay', 'payment', 'send money', 'transfer', 'fee', 'fees', 'deposit', 'easypaisa', 'jazzcash',
  'paise', 'paisay', 'raqam', 'bhejein', 'jama', 'ادائیگی', 'رقم', 'پیسے', 'فیس', 'جمع',
];

/** The text lowercased with every non-letter, non-digit run turned into one space, padded. */
function words(text: string): string {
  const flat = normalizeMessage(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return ` ${flat} `;
}

function hasAny(padded: string, list: readonly string[]): boolean {
  return list.some((w) => padded.includes(` ${w} `));
}

/** The first Scam_Signal found in `text`, or null. */
export function detectScamSignal(text: string): ScamSignal | null {
  const padded = words(text);
  if (hasAny(padded, CREDENTIALS)) return 'credentials';
  if (hasAny(padded, PRIZE)) return 'prize';
  if (hasAny(padded, URGENCY) && hasAny(padded, PAYMENT)) return 'urgent-payment';
  return null;
}
