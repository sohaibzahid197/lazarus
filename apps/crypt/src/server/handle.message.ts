import 'server-only';
import {
  FIXED_TEXTS,
  LANGUAGES,
  localDayKey,
  routeCommand,
  type GatewayDecision,
  type GatewayState,
  type InboundMessage,
  type RoutedCommand,
  type SendReport,
} from '@lazarus/brain';
import { SESSION_AI_LIMIT } from '../protocol/limits';
import type { SimulatorResponse } from '../protocol/wire.types';
import type { HandleCtx } from './brainFns';
import { messageIdFor } from './messageId';
import { repliesLeft } from './repliesLeft';
import { buildParts } from './response.build';
import { sanitizeSnapshot } from './sanitize';
import { printSnapshot } from './snapshot.print';
import { SIMULATOR_RATE_WINDOW_MS } from './simulatorSettings';
import { SPIRIT_REST_TEXT } from './spiritTexts';

// Handles one valid `message` Simulator_Request (Requirements 7.1–7.6, 9.4,
// 12.1–12.7, 13.1, 19.6). Routing, Language, splitting, STOP/START, limits,
// reminders and every reply text come from `runGatewayPipeline` (7.6).
// Judge fixes: the per-session Gemini limit (1.3–1.5, 1.7) and the spirit
// reply when Gemini fails (2.1) are applied here, in the web simulator only.

/** Pakistan_Time offset in minutes, the argument the brain's `localDayKey` takes. */
const PAKISTAN_OFFSET_MINUTES = 300;

/** AI_Command (Glossary): QUESTION, or SCAM with an argument. */
function isAiCommand(routed: RoutedCommand): boolean {
  if (routed.command === 'QUESTION') return true;
  return routed.command === 'SCAM' && !routed.argumentMissing;
}

/** Requirement 1.3: the session used all its Gemini replies and this message needs one. */
function atSessionLimit(routed: RoutedCommand, state: GatewayState, aiReplies: number, ctx: HandleCtx): boolean {
  return aiReplies >= SESSION_AI_LIMIT && !state.stopList.has(ctx.number) && isAiCommand(routed);
}

/** Requirement 2.1: each Try_Later_Text part becomes the Spirit_Rest_Text of the same Language. */
function toSpiritParts(parts: readonly string[]): string[] {
  return parts.map((part) => {
    const lang = LANGUAGES.find((l) => FIXED_TEXTS[l].tryLater === part);
    return lang === undefined ? part : SPIRIT_REST_TEXT[lang];
  });
}

/**
 * Drops receive times outside the SIMULATOR_SETTINGS rate window; they play no
 * part in any later rate check. The brain keeps 24 hours of times, which under
 * the simulator's high per-number limit would pass the Snapshot's 120-time cap
 * after 120 messages and make the next request `invalid-snapshot`.
 */
function dropStaleReceiveTimes(state: GatewayState, ctx: HandleCtx): GatewayState {
  const times = state.rate.get(ctx.number);
  if (times === undefined) return state;
  const kept = times.filter((t) => t > ctx.serverTime - SIMULATOR_RATE_WINDOW_MS);
  const rate = new Map(state.rate);
  if (kept.length > 0) rate.set(ctx.number, kept);
  else rate.delete(ctx.number);
  return { ...state, rate };
}

function inboundFor(body: string, state: GatewayState, ctx: HandleCtx): InboundMessage {
  const receiveCount = (state.rate.get(ctx.number) ?? []).length;
  return {
    id: messageIdFor(ctx.serverTime, receiveCount),
    seq: 0,
    sender: ctx.number,
    body,
    receivedAt: ctx.serverTime,
  };
}

/** The simulator hands every part to a perfect "radio": all parts are sent. */
function allSentReport(decision: GatewayDecision): SendReport | null {
  if (decision.parts.length === 0) return null;
  return { status: 'done', results: decision.parts.map(() => 'sent' as const), attempts: 1 };
}

/** Requirement 1.3: 0 parts, `sessionLimit: true`, the Snapshot as it came in, no AI call. */
function limitResponse(
  routed: RoutedCommand,
  state: GatewayState,
  aiReplies: number,
  ctx: HandleCtx,
): SimulatorResponse {
  const { ai, number, serverTime } = ctx;
  const { parts, encoding } = buildParts([], ai.secrets);
  return {
    kind: 'message',
    parts,
    encoding,
    command: routed.command,
    language: routed.language,
    outcome: null,
    deliveryOutcome: null,
    snapshot: sanitizeSnapshot(printSnapshot(state, number, aiReplies), ai.secrets),
    repliesLeft: repliesLeft(aiReplies),
    sessionLimit: true,
    serverTime,
  };
}

export async function handleMessage(
  body: string,
  state: GatewayState,
  aiReplies: number,
  ctx: HandleCtx,
): Promise<SimulatorResponse> {
  const routed = routeCommand(body);
  if (atSessionLimit(routed, state, aiReplies, ctx)) return limitResponse(routed, state, aiReplies, ctx);
  const { brain, ai, number, serverTime } = ctx;
  const today = localDayKey(serverTime, PAKISTAN_OFFSET_MINUTES);
  const decision = await brain.runGatewayPipeline(
    inboundFor(body, state, ctx),
    state,
    { paused: false, today },
    { answer: ai.answer },
  );
  const s1 = brain.applyChanges(state, decision.changes);
  const final = brain.finalizeSend(decision, allSentReport(decision), s1.counters, today);
  const s2 = dropStaleReceiveTimes(brain.applyChanges(s1, final.changes), ctx);
  // Requirements 1.4, 1.5: only an AI_Command that ended `replied` uses a Gemini reply.
  const next = isAiCommand(routed) && final.outcome === 'replied' ? aiReplies + 1 : aiReplies;
  const { parts, encoding } = buildParts(toSpiritParts(decision.parts), ai.secrets);
  return {
    kind: 'message',
    parts,
    encoding,
    command: decision.command,
    language: decision.language,
    outcome: final.outcome,
    deliveryOutcome: null,
    snapshot: sanitizeSnapshot(printSnapshot(s2, number, next), ai.secrets),
    repliesLeft: repliesLeft(next),
    sessionLimit: false,
    serverTime,
  };
}
