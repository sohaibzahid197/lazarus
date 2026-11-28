// `send-capped` example (Requirement 19.15; judge fix Requirements 1.4, 1.7,
// 1.8). The Daily_Send_Cap of SIMULATOR_SETTINGS still counts SMS parts in the
// simulator. Replies_Left counts only Gemini replies that ended `replied`, so a
// send-capped QUESTION uses none of the session's Gemini replies.
import { localDayKey } from '@lazarus/brain';
import { describe, expect, it } from 'vitest';
import { emptySnapshot } from '../protocol/emptySnapshot';
import { SESSION_AI_LIMIT } from '../protocol/limits';
import type { SessionSnapshot } from '../protocol/snapshot.types';
import type { SimulatorResponse } from '../protocol/wire.types';
import { makeHandler, post, type Harness } from '../test/handlerHarness';
import { SIMULATOR_SETTINGS } from './simulatorSettings';
/** 2026-01-01 00:00 UTC, a fixed Server_Time. */
const NOW = 1_767_225_600_000;
/** A mock AI answer long enough to need at least 2 GSM-7 parts. */
const LONG_REPLY = Array.from(
  { length: 4 },
  () => 'Keep tomatoes in a cool, dry place out of direct sun and use them soon.',
).join(' ');
/** Gemini replies already used in the session before the capped question. */
const USED = 3;
/** The empty snapshot with `handed` set for today (Pakistan_Time day key). */
function snapshotWithHanded(handed: number): SessionSnapshot {
  const base = emptySnapshot(NOW);
  expect(base.counters.dayKey).toBe(localDayKey(NOW, 300));
  return { ...base, counters: { ...base.counters, handed }, aiReplies: USED };
}
async function ask(h: Harness, snapshot: SessionSnapshot): Promise<SimulatorResponse> {
  const res = await post(h.handler, { type: 'message', body: 'How can I keep tomatoes fresh longer?', snapshot });
  expect(res.status).toBe(200);
  return res.json as SimulatorResponse;
}
describe('send-capped example', () => {
  it('caps a multi-part reply one part below the cap and uses no Gemini reply of the session', async () => {
    const cap = SIMULATOR_SETTINGS.dailySendCap;
    const h = makeHandler({ now: NOW, aiReply: LONG_REPLY });
    const r = await ask(h, snapshotWithHanded(cap - 1));
    expect(r.command).toBe('QUESTION');
    expect(r.outcome).toBe('send-capped');
    expect(r.parts).toHaveLength(0);
    expect(r.snapshot.counters.handed).toBe(cap - 1);
    expect(r.snapshot.aiReplies).toBe(USED);
    expect(r.repliesLeft).toBe(SESSION_AI_LIMIT - USED);
    expect(r.sessionLimit).toBe(false);
    expect(h.client?.calls ?? []).toHaveLength(1);
  });
  it('caps any reply when handed is at the cap, with no AI call and Replies_Left unchanged', async () => {
    const cap = SIMULATOR_SETTINGS.dailySendCap;
    const h = makeHandler({ now: NOW, aiReply: LONG_REPLY });
    const r = await ask(h, snapshotWithHanded(cap));
    expect(r.outcome).toBe('send-capped');
    expect(r.parts).toHaveLength(0);
    expect(r.snapshot.counters.handed).toBe(cap);
    expect(r.snapshot.aiReplies).toBe(USED);
    expect(r.repliesLeft).toBe(SESSION_AI_LIMIT - USED);
    expect(r.sessionLimit).toBe(false);
    expect(h.client?.calls ?? []).toHaveLength(0);
  });
});
