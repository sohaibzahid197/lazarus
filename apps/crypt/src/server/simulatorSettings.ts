import 'server-only';
import { DEFAULT_SETTINGS, type GatewaySettings } from '@lazarus/brain';

// Gateway_Settings of every Simulator_Session (judge fix). The brain's
// per-number Rate_Limiter is effectively off here: 60 messages per minute is
// more than the Ip_Rate_Limiter (30 per 10 minutes) ever lets through, so no
// command is refused and no Slow_Down_Text SMS is sent. The simulator limits
// only Gemini replies, with SESSION_AI_LIMIT per session. The real SMS gateway
// keeps DEFAULT_SETTINGS (5 per 60 minutes).

/** The brain's largest allowed perNumberLimit (range 1..60); the brain does not export its ranges. */
const SIMULATOR_PER_NUMBER_LIMIT = 60;
/** The brain's smallest allowed rateWindowMinutes (range 1..1440). */
const SIMULATOR_RATE_WINDOW_MINUTES = 1;

export const SIMULATOR_SETTINGS: GatewaySettings = Object.freeze({
  ...DEFAULT_SETTINGS,
  perNumberLimit: SIMULATOR_PER_NUMBER_LIMIT,
  rateWindowMinutes: SIMULATOR_RATE_WINDOW_MINUTES,
});

/** Receive times older than this play no part in the rate check, so they are dropped. */
export const SIMULATOR_RATE_WINDOW_MS = SIMULATOR_SETTINGS.rateWindowMinutes * 60_000;
