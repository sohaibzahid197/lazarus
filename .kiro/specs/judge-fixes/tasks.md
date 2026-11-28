# Implementation Plan: Judge Fixes

## Overview

Finish the Crypt session limit and client polish, fix flaky tests, untrack the keystore, fix Necromancer fallout, then verify three times, update the journal and commit. Brain work is already done in the working tree and is not redone. Every task ends with its tests passing.

## Tasks

- [x] 1. Wire the Crypt server session limit
  - [x] 1.1 Parse and print aiReplies
    - In `apps/crypt/src/server/snapshot.parse.ts`: add `aiReplies` to `TOP_KEYS`, read it as an integer 0..SESSION_AI_LIMIT (else `'bad-count'`), return it, and replace `DEFAULT_SETTINGS` with `SIMULATOR_SETTINGS` in `buildState`
    - In `snapshot.print.ts`: print `aiReplies`
    - Thread `aiReplies` through `handler.ts` and `handle.deliver.ts` unchanged
    - _Requirements: 1.1, 1.2, 1.6, 1.8_
  - [x] 1.2 Add the limit gate, counting and spirit swap in `handle.message.ts`
    - Gate before the brain call: if `aiReplies >= SESSION_AI_LIMIT`, the number is not opted out, and the routed command is QUESTION or SCAM with an argument, return 0 parts, `sessionLimit: true` and the unchanged snapshot, with no AI call
    - After the brain call, add 1 only for an AI_Command with outcome `replied` (forced scam signals count)
    - Replace parts equal to `FIXED_TEXTS[lang].tryLater` with `SPIRIT_REST_TEXT[lang]`
    - Set `repliesLeft = SESSION_AI_LIMIT - aiReplies` and `sessionLimit: false` otherwise. Simplify or remove `server/repliesLeft.ts`
    - _Requirements: 1.3, 1.4, 1.5, 1.7, 2.1_
  - [x] 1.3 Satisfy the source guard without weakening it
    - Remove the `perNumberLimit: 60` and `rateWindowMinutes: 1` literals from `simulatorSettings.ts` by deriving them from named constants (the brain settings range max, or named constants tied to the IP limiter)
    - Only if that fails, exempt `simulatorSettings.ts` in `src/test/sourceGuards.unit.test.ts`, with a comment explaining why
    - Run `npm run typecheck` and `npm run lint` in apps/crypt until both pass
    - _Requirements: 1.8, 3.7_
  - [x] 1.4 Update existing server tests and arbitraries
    - Snapshot arbitraries: add `aiReplies`. Session arbitraries: `MAX_ARB_PARTS` 4→3, `repliesLeft` up to 10, `sessionLimit`, `aiReplies`
    - Update handler.repliesleft, handler.limit, handler.sendcap, handler.slowdown, handler.message.model, the printer/reset properties, and handler.trylater (expects spirit text)
    - Update the `clientIp` tests in foundation.unit.test.ts for the order x-vercel-forwarded-for first entry, x-real-ip, last x-forwarded-for entry, then 'unknown'
    - _Requirements: 1.1–1.8, 2.1_
  - [x] 1.5 Write property tests for aiReplies round trip and bad count
    - **Property 1: aiReplies print/parse round trip**
    - **Property 2: Bad count rejected**
    - **Validates: Requirements 1.1, 1.2**
  - [x] 1.6 Write property tests for the counter model, limit gate and deliver
    - **Property 3: Session counter model** (only QUESTION/SCAM count; HELP, STOP, REMIND, LIST never count)
    - **Property 4: Limit gate makes no AI call**
    - **Property 5: Deliver preserves count**
    - **Validates: Requirements 1.3, 1.4, 1.5, 1.6, 1.7**
  - [x] 1.7 Write a property test for the spirit swap
    - **Property 6: Spirit swap** (Gemini error, quota, no key)
    - **Validates: Requirements 2.1**
    - Run `npm test` in apps/crypt until it passes

- [x] 2. Polish the Crypt client
  - [x] 2.1 Update the session reducer and texts
    - `session.reducer.ts`: initial and reset `repliesLeft = SESSION_AI_LIMIT`. On `sessionLimit`, append the new `ui/texts.ts` note and set a highlight flag (cleared on reset). After a STOP outcome, append the grey note "Opted out. Text START to resume."
    - Update `outcomeNotes` as needed
    - _Requirements: 3.1, 3.2, 3.3_
  - [x] 2.2 Update PhoneMock and RepliesLeft
    - Highlight the New session button with a data attribute or class styled only with theme tokens. Use `SESSION_AI_LIMIT` in `RepliesLeft.tsx` and `repliesAnnouncement`
    - _Requirements: 3.1, 3.2_
  - [x] 2.3 Make example buttons send immediately and add the mobile example row
    - `ExampleList` `onClick` calls OuijaSimulator `send(text)`. The buttons are disabled when `sendDisabled` is true
    - `globals.css`: below 768px, show the examples as a horizontally scrollable row above the input, using theme tokens only
    - _Requirements: 3.4, 3.5_
  - [x] 2.4 Remove TRANSLATE, "coming soon" and "jald" texts
    - Grep the app sources across the repo, including `dashboard/dashboard.data.ts`, and fix any hits
    - _Requirements: 3.6_
  - [x] 2.5 Update and add client unit and e2e tests
    - Update component tests that expect "of 5" or 4 parts
    - Add tests for the session limit note and highlight, the STOP note, and examples sending immediately (including the disabled case)
    - Update e2e smoke, a11y and privacy specs ("Replies left: 10 of 10", spirit text instead of Try_Later, example and tab-order changes). Add a 375px mobile example row check
    - Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run e2e` in apps/crypt until all pass
    - _Requirements: 3.1–3.6_

- [x] 3. Checkpoint: make sure all Crypt tests pass, and ask the user if questions arise.

- [x] 4. Fix flaky tests
  - [x] 4.1 Add explicit timeouts or fewer `numRuns`, with no assertion changes
    - `apps/crypt/src/test/arbitraries/session.sanity.test.ts`
    - `apps/necromancer/__tests__/settingsScreen.publish.test.tsx`
    - Brain answer.cache Property 15 (grep "Property 15" in `packages/brain/src/answer.cache*.test.ts`)
    - Run each affected suite until it passes
    - _Requirements: 4.1_

- [x] 5. Untrack the debug keystore
  - [x] 5.1 Run `git rm --cached apps/necromancer/android/app/debug.keystore` and add the path to `.gitignore`
    - Confirm `git status` shows the file as deleted from the index and untracked on disk
    - _Requirements: 5.1_

- [x] 6. Fix Necromancer fallout
  - [x] 6.1 Run the Necromancer Jest suite and fix failures
    - Includes `__tests__/docs.test.ts`, the HELP text changes, MAX_PARTS=3, and stop alias asset v2
    - _Requirements: 6.1_
  - [x] 6.2 Run the Kotlin JVM suite and fix failures
    - `./gradlew :app:testDebugUnitTest` in apps/necromancer/android
    - _Requirements: 6.1_

- [x] 7. Verify every suite 3 times
  - [x] 7.1 Run each suite 3 consecutive times and fix any failure, then restart the count
    - Brain: `npx vitest --run`, `npx tsc --noEmit`, `npx eslint src`
    - Crypt: `npm test`, `npm run e2e`
    - Necromancer Jest, the Kotlin JVM suite, and root `npm run lint` and `npm run typecheck`
    - _Requirements: 7.1_

- [x] 8. Update the journal
  - [x] 8.1 Append a dated "polish: judge fixes" section to `docs/kiro-journal.md` in its existing style
    - List all 7 fixes and these decisions: the STOP word rule matches only `stop` (band/بند stay first-word only, so "dukaan kab band hoti hai" is not an opt-out); "9 baje" means the nearest 9:00/21:00 (kal/parson give the morning time, aaj gives today only); the session limit is 10 Gemini replies, commands are free, and the SMS gateway keeps 5/hour; the in-character spirit reply is web only; a forced LIKELY SCAM skips Gemini; bare "pin" is not a signal; stop asset v2; and the source guard decision from 1.3
    - Run necromancer `__tests__/docs.test.ts` if it covers the journal
    - _Requirements: 7.2_

- [x] 9. Commit and push
  - [x] 9.1 Stage only the listed paths and check the staged diff
    - `git add packages/brain apps/crypt apps/necromancer .kiro/steering/sms-rules.md .kiro/specs/judge-fixes docs/kiro-journal.md .gitignore` plus the keystore removal
    - Check `git diff --cached` for `AIza` and build output (`.next`, `node_modules`, `build/`, `dist/`). Unstage any hits
    - _Requirements: 7.3_
  - [x] 9.2 Commit "polish: judge fixes" and run `git push origin main` without force
    - _Requirements: 7.4_

## Notes

- No tasks are optional. Every task ends with its tests passing.
- Never weaken assertions. Use TypeScript strict mode, no `any`, and no secrets.
- The brain changes already in the working tree are not redone.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "4.1", "5.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "2.1", "2.4"] },
    { "id": 3, "tasks": ["1.4", "2.2", "6.1"] },
    { "id": 4, "tasks": ["1.5", "2.3", "6.2"] },
    { "id": 5, "tasks": ["1.6"] },
    { "id": 6, "tasks": ["1.7"] },
    { "id": 7, "tasks": ["2.5"] },
    { "id": 8, "tasks": ["7.1"] },
    { "id": 9, "tasks": ["8.1"] },
    { "id": 10, "tasks": ["9.1"] },
    { "id": 11, "tasks": ["9.2"] }
  ]
}
```
