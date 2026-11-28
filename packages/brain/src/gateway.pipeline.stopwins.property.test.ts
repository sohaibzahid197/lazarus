// Feature: necromancer-sms-gateway, Property 6: STOP always wins
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createMockClient, type MockClient } from './ai.mock.js';
import { ALIAS_TABLE } from './aliases.js';
import { createMemoryCache } from './answer.cache.js';
import { answerQuestion, checkScam } from './answer.service.js';
import {
  GATEWAY_PBT_OPTIONS,
  anyBody,
  body,
  canonicalNumber,
  fillerStopBody,
  formattingOf,
  gatewayState,
  languageArb,
  stopAliasBody,
  stopPhraseBody,
  timeArb,
} from './gateway.arbitraries.js';
import { GATEWAY_TEXTS } from './gateway.texts.js';
import {
  applyChanges,
  finalizeSend,
  runGatewayPipeline,
  type PipelineDeps,
} from './gateway.pipeline.js';
import type {
  CanonicalNumber,
  GatewayDecision,
  GatewayState,
  InboundMessage,
} from './gateway.types.js';
import { decideDelivery } from './reminder.delivery.js';
import type { Reminder, ReminderId } from './reminder.types.js';
import { routeCommand } from './router.js';
import { caseMutate } from './router.arbitraries.js';
import { joinSms } from './sms.js';

const aliasesOf = (command: string): string[] =>
  [...ALIAS_TABLE].filter(([, c]) => c === command).map(([alias]) => alias);

/** An alias of `command` in any letter case, with an optional argument from `tail`. */
function aliasBody(command: string, tail: fc.Arbitrary<string>): fc.Arbitrary<string> {
  return fc
    .tuple(
      fc.constantFrom(...aliasesOf(command)).chain(caseMutate),
      fc.option(tail, { nil: undefined }),
    )
    .map(([alias, arg]) => (arg === undefined ? alias : `${alias} ${arg}`));
}

const freeArg = languageArb.chain(body);

/** Bodies drawn from STOP, START, HELP, SCAM and every other form in all three Languages. */
const sequenceBody: fc.Arbitrary<string> = fc.oneof(
  { arbitrary: stopAliasBody, weight: 3 },
  // roman-urdu-gaps: filler + STOP alias and Stop_Phrase bodies (STOP and non-STOP).
  { arbitrary: fillerStopBody, weight: 2 },
  { arbitrary: stopPhraseBody, weight: 2 },
  { arbitrary: aliasBody('START', freeArg), weight: 2 },
  { arbitrary: aliasBody('HELP', freeArg), weight: 1 },
  { arbitrary: aliasBody('SCAM', freeArg), weight: 2 },
  { arbitrary: anyBody, weight: 4 },
);

interface Step {
  readonly body: string;
  readonly address: string;
  readonly gapMs: number;
  readonly paused: boolean;
}

interface Scenario {
  readonly number: CanonicalNumber;
  readonly state: GatewayState;
  readonly steps: readonly Step[];
  readonly start: number;
  readonly withKey: boolean;
  readonly sameDay: boolean;
}

const scenario: fc.Arbitrary<Scenario> = canonicalNumber.chain((number) =>
  gatewayState([number]).chain((raw) => {
    // The sender is never the Own_Number in this property.
    const ownNumber = raw.settings.ownNumber === number ? null : raw.settings.ownNumber;
    const state: GatewayState = { ...raw, settings: { ...raw.settings, ownNumber } };
    const step: fc.Arbitrary<Step> = fc.record({
      body: sequenceBody,
      address: formattingOf(number, state.settings.defaultCountryCode).map((f) => f.address),
      gapMs: fc.integer({ min: 0, max: 10 * 60_000 }),
      paused: fc.boolean(),
    });
    return fc.record({
      number: fc.constant(number),
      state: fc.constant(state),
      steps: fc.array(step, { minLength: 1, maxLength: 12 }),
      start: timeArb,
      withKey: fc.boolean(),
      sameDay: fc.boolean(),
    });
  }),
);

interface Spies {
  readonly deps: PipelineDeps;
  readonly client: MockClient;
  readonly count: () => number;
}

function spies(withKey: boolean, clockAt: () => number): Spies {
  let calls = 0;
  const client = createMockClient([{ text: 'A short answer.' }]);
  const deps: PipelineDeps = {
    answer: withKey ? { client, cache: createMemoryCache(), clock: clockAt } : null,
    answerQuestion: (...args) => {
      calls += 1;
      return answerQuestion(...args);
    },
    checkScam: (...args) => {
      calls += 1;
      return checkScam(...args);
    },
    // No real timers: the backstop never fires.
    startTimer: () => () => undefined,
  };
  return { deps, client, count: () => calls + client.calls.length };
}

/** Folds the decision and its send finalization into the state (all parts sent). */
function fold(state: GatewayState, decision: GatewayDecision, today: string): GatewayState {
  const afterDecision = applyChanges(state, decision.changes);
  const report =
    decision.parts.length === 0
      ? null
      : {
          status: 'done' as const,
          results: decision.parts.map(() => 'sent' as const),
          attempts: 1 as const,
        };
  const final = finalizeSend(decision, report, afterDecision.counters, today);
  return applyChanges(afterDecision, final.changes);
}

describe('Property 6: STOP always wins', () => {
  it('Req 3.10, 3.3, 3.1: no Reply_Parts for STOP or any message after it until START', async () => {
    await fc.assert(
      fc.asyncProperty(scenario, async (sc) => {
        let state = sc.state;
        let now = sc.start;
        const today = sc.sameDay ? state.counters.dayKey : '2099-01-01';
        const spy = spies(sc.withKey, () => now);
        // Model: stopped since the last STOP (or already listed) and no START since.
        let stopped = state.stopList.has(sc.number);
        for (const [i, step] of sc.steps.entries()) {
          now += step.gapMs;
          const msg: InboundMessage = {
            id: `m${String(i)}`,
            seq: i,
            sender: step.address,
            body: step.body,
            receivedAt: now,
          };
          const command = routeCommand(step.body).command;
          const before = spy.count();
          const decision = await runGatewayPipeline(
            msg,
            state,
            { paused: step.paused, today },
            spy.deps,
          );
          if (command === 'STOP') {
            expect(decision.outcome).toBe('stopped');
            expect(decision.parts).toEqual([]);
            expect(spy.count()).toBe(before);
            expect(decision.changes).toContainEqual({ type: 'stop-add', number: sc.number });
            expect(decision.changes.some((c) => c.type === 'reminder-add')).toBe(false);
            stopped = true;
          } else if (command === 'START') {
            // START resumes replies with the Welcome_Back_Text (or a limit text, never an answer).
            if (decision.outcome === 'started' && decision.parts.length > 0) {
              expect(joinSms([...decision.parts])).toBe(GATEWAY_TEXTS[decision.language].welcomeBack);
            }
            expect(spy.count()).toBe(before);
            // A paused gateway acts only on STOP, so a paused START leaves the number stopped.
            if (!step.paused) stopped = false;
          } else if (stopped) {
            expect(decision.parts).toEqual([]);
            // Requirement 9.10: a paused gateway reports ignored-paused first.
            expect(decision.outcome).toBe(step.paused ? 'ignored-paused' : 'ignored-stopped');
            expect(spy.count()).toBe(before);
          }
          state = fold(state, decision, today);
          if (command === 'STOP') {
            expect(state.stopList.has(sc.number)).toBe(true);
            expect([...state.stopList].filter((n) => n === sc.number)).toHaveLength(1);
          }
        }
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });

  it('roman-urdu-gaps 3.16: STOP via a Filler_Token or Stop_Phrase is handled like a plain STOP', async () => {
    // **Validates: Requirements 3.15, 3.16**
    const ruleStopBody = fc
      .oneof(fillerStopBody, stopPhraseBody)
      .filter((b) => routeCommand(b).command === 'STOP');
    await fc.assert(
      fc.asyncProperty(scenario, ruleStopBody, fc.boolean(), async (sc, stopBody, paused) => {
        const first = sc.steps[0] as Step;
        const today = sc.sameDay ? sc.state.counters.dayKey : '2099-01-01';
        const spy = spies(sc.withKey, () => sc.start);
        const msgOf = (b: string): InboundMessage => ({
          id: 'm0',
          seq: 0,
          sender: first.address,
          body: b,
          receivedAt: sc.start,
        });
        const decision = await runGatewayPipeline(msgOf(stopBody), sc.state, { paused, today }, spy.deps);
        const plain = await runGatewayPipeline(msgOf('STOP'), sc.state, { paused, today }, spy.deps);
        expect(spy.count()).toBe(0);
        expect(decision.command).toBe('STOP');
        expect(decision.outcome).toBe('stopped');
        expect(decision.parts).toEqual([]);
        expect(decision.changes).toEqual(plain.changes);
        expect(decision.changes).toContainEqual({ type: 'stop-add', number: sc.number });
        expect(JSON.stringify(decision)).not.toContain(stopBody.trim());
      }),
      GATEWAY_PBT_OPTIONS,
    );
  });
});

/** 2025-01-15T05:00:00Z, 10:00 Pakistan_Time. */
const T0 = 1_736_917_200_000;
const DAY0 = '2025-01-15';

describe('roman-urdu-gaps: "mujhe msg mat bhejo" then START', () => {
  it('sends nothing, reminders included, until START, then the Welcome_Back_Text', async () => {
    // **Validates: Requirements 3.15, 3.16**
    const [number] = fc.sample(canonicalNumber, { seed: 815, numRuns: 1 }) as [CanonicalNumber];
    const due: Reminder = {
      id: 'r:example-1' as ReminderId,
      number,
      slot: 1,
      dueAt: T0 + 60_000,
      text: 'dawai',
      language: 'roman-ur',
      createdAt: T0 - 60_000,
      handedAt: null,
    };
    let state: GatewayState = {
      stopList: new Set(),
      allowlist: new Set(),
      rate: new Map(),
      slowDown: new Map(),
      counters: {
        dayKey: DAY0,
        received: 0,
        repliesSent: 0,
        replied: 0,
        partsSent: 0,
        ignored: 0,
        handed: 0,
      },
      settings: {
        allowlistMode: false,
        perNumberLimit: 60,
        rateWindowMinutes: 1,
        dailySendCap: 2000,
        defaultCountryCode: '92',
        ownNumber: null,
      },
      reminders: { status: 'ok', reminders: [due] },
    };
    let now = T0;
    const spy = spies(true, () => now);
    const send = async (body: string): Promise<GatewayDecision> => {
      now += 1_000;
      const msg: InboundMessage = { id: `m${String(now)}`, seq: now, sender: number, body, receivedAt: now };
      const d = await runGatewayPipeline(msg, state, { paused: false, today: DAY0 }, spy.deps);
      state = fold(state, d, DAY0);
      return d;
    };

    const stopBody = 'mujhe msg mat bhejo';
    expect(routeCommand(stopBody).command).toBe('STOP');
    const stop = await send(stopBody);
    expect(stop.outcome).toBe('stopped');
    expect(stop.parts).toEqual([]);
    expect(stop.changes).toContainEqual({ type: 'stop-add', number });
    expect(JSON.stringify(stop)).not.toContain(stopBody);
    expect(spy.count()).toBe(0);
    expect(state.stopList.has(number)).toBe(true);

    const ignored = await send('kal barish hogi?');
    expect(ignored.outcome).toBe('ignored-stopped');
    expect(ignored.parts).toEqual([]);
    expect(spy.count()).toBe(0);

    // The Reminder as first loaded (its removal ignored) is still never sent.
    const delivery = decideDelivery(due, state, due.dueAt + 1_000, DAY0);
    expect(delivery.kind).not.toBe('send');

    const start = await send('START');
    expect(start.outcome).toBe('started');
    expect(joinSms([...start.parts])).toBe(GATEWAY_TEXTS[start.language].welcomeBack);
    expect(spy.count()).toBe(0);
    expect(state.stopList.has(number)).toBe(false);

    const answered = await send('kal barish hogi?');
    expect(answered.outcome).toBe('replied');
    expect(answered.parts.length).toBeGreaterThan(0);
  });
});
