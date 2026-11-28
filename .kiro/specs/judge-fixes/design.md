# Design Document: Judge Fixes

## Overview

The brain work is done. This design finishes the Crypt simulator (a per-session limit of 10 Gemini replies, an in-character reply when Gemini fails, client notes, one-tap examples), fixes flaky tests, removes the committed debug keystore, fixes Necromancer fallout, then verifies, documents and commits.

## Architecture

```mermaid
flowchart LR
  Client[session.reducer + PhoneMock] -->|Snapshot incl. aiReplies| Parse[snapshot.parse]
  Parse --> Handler[handler.ts]
  Handler --> Msg[handle.message]
  Handler --> Del[handle.deliver]
  Msg -->|limit check, then brain with SIMULATOR_SETTINGS| Brain[@lazarus/brain]
  Msg -->|count, spirit swap, repliesLeft| Print[snapshot.print]
  Del -->|aiReplies unchanged| Print
  Print --> Client
```

## Components and Interfaces

### snapshot.parse.ts
- Add `aiReplies` to `TOP_KEYS`.
- Read `aiReplies` as an integer in `0..SESSION_AI_LIMIT`. Anything else fails with `'bad-count'`.
- `buildState` uses `SIMULATOR_SETTINGS` instead of `DEFAULT_SETTINGS`.
- Return `aiReplies` with the parsed state.

### snapshot.print.ts
- Write `aiReplies` into the output Snapshot.

### handle.message.ts

```typescript
const isAiCommand = (cmd: RoutedCommand): boolean =>
  cmd.kind === 'QUESTION' || (cmd.kind === 'SCAM' && cmd.text.trim().length > 0);

// 1. Route first (pure). 2. Limit gate before any AI call.
if (aiReplies >= SESSION_AI_LIMIT && !isOptedOut(state, from) && isAiCommand(routed)) {
  return { parts: [], sessionLimit: true, repliesLeft: 0, snapshot: input };
}
// 3. Run brain. 4. Count only AI replies (forced scam signals included).
const next = isAiCommand(routed) && outcome === 'replied' ? aiReplies + 1 : aiReplies;
// 5. Spirit swap, web only.
const shown = parts.map((p) => (p === FIXED_TEXTS[lang].tryLater ? SPIRIT_REST_TEXT[lang] : p));
// 6. repliesLeft = SESSION_AI_LIMIT - next, sessionLimit: false.
```

- `server/repliesLeft.ts` becomes the one-line `SESSION_AI_LIMIT - aiReplies` helper, or it is removed and its callers inline the expression. It no longer reads the rate window or the daily cap.

### handle.deliver.ts / handler.ts
- Pass `aiReplies` through unchanged.

### Source guard
- `simulatorSettings.ts` must not contain `perNumberLimit: 60`. Derive the value from a named constant: either the brain's exported settings range maximum for `perNumberLimit`, if one exists, or a named `SIMULATOR_PER_NUMBER_LIMIT` constant whose value comes from the IP limiter constant. `rateWindowMinutes` follows the same approach. The guard regex stays as it is. If no non-literal form passes, change the guard deliberately to exempt `simulatorSettings.ts` only, and record the reason in a guard comment and the journal.

### Client
- `session.reducer.ts`: initial and reset `repliesLeft = SESSION_AI_LIMIT`. On `sessionLimit`, append a system note `TEXTS.sessionLimitNote` and set `highlightNewSession: true` (cleared on reset). After a STOP outcome, append a grey system note `"Opted out. Text START to resume."`.
- `PhoneMock`: the New session button gets `data-highlight="true"` with a soul-green outline (`#39FF88` via a CSS variable). `RepliesLeft.tsx` and `repliesAnnouncement` use `SESSION_AI_LIMIT`.
- `ExampleList`: `onClick` calls OuijaSimulator `send(text)`. Buttons are disabled when `sendDisabled` is true.
- `globals.css`: below 768px, `.examples` becomes `display:flex; overflow-x:auto` and sits above the input. Only theme tokens and the 4/8/12/16 spacing scale are used.
- Grep `apps/` and `packages/` sources for `TRANSLATE`, `coming soon` and `jald`. Remove any user-visible hits, including in `dashboard.data.ts`.

## Data Models

```typescript
interface Snapshot { /* existing fields */ aiReplies: number } // 0..SESSION_AI_LIMIT
interface MessageResponse {
  parts: string[];          // ≤ MAX_REPLY_PARTS (3)
  repliesLeft: number;      // 0..SESSION_AI_LIMIT
  sessionLimit: boolean;
  snapshot: Snapshot;
}
```

## Error Handling

- Bad `aiReplies` returns HTTP 400 with `bad-count` and the existing privacy-safe error body.
- Gemini error, quota or a missing key produces brain Try_Later_Text, which is shown as Spirit_Rest_Text in the web simulator only. The SMS gateway is unchanged.
- At the session limit nothing reaches Gemini. The client shows a note and never shows a fake rate-limit SMS.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: aiReplies print/parse round trip

For any valid Snapshot with `aiReplies` in 0..SESSION_AI_LIMIT, parsing the printed Snapshot returns an equal state and the same `aiReplies`.

**Validates: Requirements 1.2**

### Property 2: Bad count rejected

For any Snapshot whose `aiReplies` is missing, non-integer, negative or above SESSION_AI_LIMIT, parsing fails with `bad-count`.

**Validates: Requirements 1.1**

### Property 3: Session counter model

For any sequence of messages, after each message `aiReplies` equals the previous value plus 1 when the message was an AI_Command with outcome `replied`, and equals the previous value otherwise. `repliesLeft` equals SESSION_AI_LIMIT minus `aiReplies`.

**Validates: Requirements 1.4, 1.5, 1.7**

### Property 4: Limit gate makes no AI call

For any Snapshot with `aiReplies = SESSION_AI_LIMIT` and any AI_Command from a number that is not opted out, the handler returns 0 parts, `sessionLimit: true` and the unchanged Snapshot, and the fake AI client records 0 calls.

**Validates: Requirements 1.3**

### Property 5: Deliver preserves count

For any valid deliver request, the output `aiReplies` equals the input `aiReplies`.

**Validates: Requirements 1.6**

### Property 6: Spirit swap

For any language and any failing AI client, no returned part equals Try_Later_Text and the reply contains Spirit_Rest_Text for that language.

**Validates: Requirements 2.1**

## Testing Strategy

- Property tests use fast-check with at least 100 runs, tagged `Feature: judge-fixes, Property N: ...`. They live in `apps/crypt/src/server/handler.*.property.test.ts` and use the existing arbitraries with `aiReplies` added and `MAX_ARB_PARTS = 3`.
- Unit tests cover `clientIp` header order, the reducer notes and highlight, ExampleList sending immediately, and SIMULATOR_SETTINGS use.
- E2E tests check "Replies left: 10 of 10", spirit text instead of Try_Later_Text, examples sending on click, the mobile example row at 375px, and the STOP note.
- Flaky tests get explicit timeouts or fewer `numRuns`. No assertions change.
