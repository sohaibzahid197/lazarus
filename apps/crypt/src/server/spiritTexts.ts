import 'server-only';
import type { Language } from '@lazarus/brain';

// In-character reply of the web simulator when Gemini fails, its quota runs
// out or no key is set (judge fix). Short, kind and plain, like every reply,
// and a single SMS part in each Language. The real SMS gateway keeps the
// brain's plain Try_Later_Text.
export const SPIRIT_REST_TEXT: Readonly<Record<Language, string>> = {
  en: 'The spirits are resting right now. Please ask again in a little while.',
  'roman-ur': 'Rooh abhi aaraam kar rahi hai. Thori dair baad dobara poochein.',
  ur: 'روحیں ابھی آرام کر رہی ہیں۔ تھوڑی دیر بعد دوبارہ پوچھیں۔',
};
