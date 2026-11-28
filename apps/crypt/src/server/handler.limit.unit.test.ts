// Session limit walk example (judge fix Requirements 1.3–1.5, 1.7, 1.8; was
// the Replies_Left walk of Requirements 18.10, 19.6). The simulator no longer
// trips the brain's per-number Rate_Limiter at 5 messages: SIMULATOR_SETTINGS
// turn it off, and the session instead has SESSION_AI_LIMIT Gemini replies.
// Commands such as HELP are free and never count.
import { GATEWAY_TEXTS, splitSms } from '@lazarus/brain';
import { describe, expect, it } from 'vitest';
import { emptySnapshot } from '../protocol/emptySnapshot';
import { SESSION_AI_LIMIT } from '../protocol/limits';
import type { SessionSnapshot } from '../protocol/snapshot.types';
import type { SimulatorResponse } from '../protocol/wire.types';
import { DEFAULT_AI_REPLY, makeHandler, post, type Harness } from '../test/handlerHarness';
import { SIMULATOR_SETTINGS } from './simulatorSettings';
/** 2026-01-01 00:00 UTC, a fixed Server_Time start. */
const START = 1_767_225_600_000;
/** Gap between requests: 1 s, so the old 5-per-hour limit would trip on the 6th message. */
const STEP_MS = 1_000;
function clock(): { now: () => number; advance: () => void } {
  let t = START;
  return { now: () => t, advance: () => (t += STEP_MS) };
}
async function send(h: Harness, body: string, snapshot: SessionSnapshot): Promise<SimulatorResponse> {
  const res = await post(h.handler, { type: 'message', body, snapshot });
  expect(res.status).toBe(200);
  return res.json as SimulatorResponse;
}
/** A different question each time, so no answer comes from the cache. */
const question = (i: number): string => `How long do I boil ${String(i)} eggs?`;
const texts = (r: SimulatorResponse): string[] => r.parts.map((p) => p.text);
describe('Session limit walk', () => {
  it('counts Gemini replies down to 0, keeps HELP free, refuses the next QUESTION, and starts over after a Session_Reset', async () => {
    const c = clock();
    const h = makeHandler({ now: c.now });
    const helpParts = splitSms(GATEWAY_TEXTS.en.help);
    let snapshot = emptySnapshot(c.now());
    for (let i = 1; i <= SESSION_AI_LIMIT; i += 1) {
      const r = await send(h, question(i), snapshot);
      expect(r.command).toBe('QUESTION');
      expect(r.outcome).toBe('replied');
      expect(texts(r)).toEqual([DEFAULT_AI_REPLY]);
      expect(r.snapshot.aiReplies).toBe(i);
      expect(r.repliesLeft).toBe(SESSION_AI_LIMIT - i);
      expect(r.sessionLimit).toBe(false);
      snapshot = r.snapshot;
      c.advance();
      // HELP between questions is answered and uses no Gemini reply (1.5).
      const help = await send(h, 'HELP', snapshot);
      expect(help.outcome).toBe('replied');
      expect(texts(help)).toEqual(helpParts);
      expect(help.snapshot.aiReplies).toBe(i);
      expect(help.repliesLeft).toBe(SESSION_AI_LIMIT - i);
      expect(help.sessionLimit).toBe(false);
      snapshot = help.snapshot;
      c.advance();
    }
    expect(h.client?.calls ?? []).toHaveLength(SESSION_AI_LIMIT);
    // At the limit: 0 parts, sessionLimit, the snapshot unchanged, and no AI call (1.3).
    const limited = await send(h, question(SESSION_AI_LIMIT + 1), snapshot);
    expect(limited.command).toBe('QUESTION');
    expect(limited.outcome).toBeNull();
    expect(limited.parts).toHaveLength(0);
    expect(limited.sessionLimit).toBe(true);
    expect(limited.repliesLeft).toBe(0);
    expect(limited.snapshot).toStrictEqual(snapshot);
    const scam = await send(h, 'SCAM Your parcel is held at customs, open this link to release it', snapshot);
    expect(scam.command).toBe('SCAM');
    expect(scam.parts).toHaveLength(0);
    expect(scam.sessionLimit).toBe(true);
    expect(scam.snapshot).toStrictEqual(snapshot);
    expect(h.client?.calls ?? []).toHaveLength(SESSION_AI_LIMIT);
    c.advance();
    // Commands stay free at the limit.
    const help = await send(h, 'HELP', snapshot);
    expect(help.outcome).toBe('replied');
    expect(texts(help)).toEqual(helpParts);
    expect(help.sessionLimit).toBe(false);
    expect(help.repliesLeft).toBe(0);
    c.advance();
    const fresh = await send(h, question(0), emptySnapshot(c.now()));
    expect(fresh.outcome).toBe('replied');
    expect(texts(fresh)).toEqual([DEFAULT_AI_REPLY]);
    expect(fresh.repliesLeft).toBe(SESSION_AI_LIMIT - 1);
    expect(fresh.sessionLimit).toBe(false);
    expect(h.client?.calls ?? []).toHaveLength(SESSION_AI_LIMIT + 1);
  });

  it('keeps a long session valid: receive times outside the rate window are dropped, never 121 printed', async () => {
    // 120 messages in the last hour, which SIMULATOR_SETTINGS all accept.
    const times = Array.from({ length: 120 }, (_, i) => START - 3_600_000 + i * 30_000);
    const h = makeHandler({ now: START });
    const r = await send(h, 'HELP', { ...emptySnapshot(START), receiveTimes: times });
    expect(r.outcome).toBe('replied');
    const windowMs = SIMULATOR_SETTINGS.rateWindowMinutes * 60_000;
    expect(r.snapshot.receiveTimes).toEqual([...times.filter((t) => t > START - windowMs), START]);
    const next = await post(h.handler, { type: 'message', body: 'HELP', snapshot: r.snapshot });
    expect(next.status).toBe(200);
  });
});
