# Implementation Plan

## Overview

Fix the three Roman Urdu gaps found by the lazarus-brain MCP probe: a leading filler before a command (gap 1), a day word with no hour (gap 2) and "do not send" opt-outs (gap 3). Exploration tests run first on the unfixed code and must fail. Preservation tests are written against a Legacy snapshot and must pass on the unfixed code. Then the fixes, the intentional test updates and the remaining properties follow. Every task ends with its tests passing, except task 1, whose exploration tests are expected to fail until task 7.

Decision for the open case in design.md (Fix Implementation, item 15): "kal in 5 minutes x" stays `no-time`. `readDayOnly` backs off when a relative-duration expression ("in N minutes", "N ghante baad", or anything `readRelative` would read) follows the Day_Word and optional Filler_Word.

Probe time used everywhere: 2026-11-28T15:00:00+05:00 (`Date.parse('2026-11-28T10:00:00Z')`).

## Tasks

- [x] 1. Write bug condition exploration tests
  - **Property 1: Bug Condition** - Filler before a command alias, Day_Only reminder and short Stop_Phrase opt-outs
  - **CRITICAL**: These tests MUST FAIL on unfixed code. Failure confirms the bugs exist
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: The tests encode the expected behavior. They validate the fix when they pass after task 7
  - **GOAL**: Surface counterexamples that show C1, C2 and C3 from bugfix.md
  - **Scoped PBT Approach**: The bugs are deterministic, so scope each property to the concrete failing forms
  - Create `packages/brain/src/roman-urdu-gaps.unit.test.ts`. It chains `routeCommand`, `parseReminder`, `resolveDueTime` and `formatWhen` at the Probe time for the exact 10 Probe_Messages from docs/kiro-journal.md ("MCP: lazarus-brain server"):
    - "yaad dilao kal subah 9 dawai": REMIND, due 2026-11-29 09:00 PKT
    - "yaad 10 minute baad chai": REMIND, due 2026-11-28 15:10 PKT
    - "yaad dilao shaam 6 baje dukaan": REMIND, due 2026-11-28 18:00 PKT
    - "band karo": STOP
    - "dukaan kab band hoti hai": QUESTION
    - "dhoka aap ka inaam nikla hai pin bhejein": SCAM
    - "madad chahiye": HELP
    - "mujhe yaad dilana 8pm namaz": REMIND, argument "dilana 8pm namaz", due 2026-11-28 20:00 PKT, text "namaz" (gap 1)
    - "yaad karao parson doctor": REMIND, due 2026-11-30 09:00 PKT, text "doctor" (gap 2)
    - "mujhe msg mat bhejo": STOP and `stopKeywordCheck` true (gap 3)
  - Add the extra required cases to the same file: "mujhe madad chahiye" is HELP with language Roman Urdu; "dukaan kab band hoti hai" is QUESTION; "paise mat bhejo?" and "pin mat bhejo" are QUESTION with `stopKeywordCheck` false
  - Add the design overlap edges: "zara band karo" is STOP with `stopKeywordCheck` true; "Mat bhejein!" and "مت بھیجو 🙏" are STOP; "mujhe yaad msg mat bhejo" is STOP; `parseReminder('karao parson doctor')` is ok at 09:00
  - Create `packages/brain/src/roman-urdu-gaps.bugcondition.property.test.ts` (header `// Feature: roman-urdu-gaps, Property 1: Bug Condition`), using `GATEWAY_PBT_OPTIONS` and `REMINDER_PBT_OPTIONS`:
    - C1: for `f + " " + a + r` (Filler_Token with random case and optional trailing `.,!?:;`, any `ALIAS_TABLE` key `a`, tail `r` that keeps `stopWordRule` and the Stop_Phrase rule false), `routeCommand` gives the same `command`, `argument` and `argumentMissing` as `routeCommand(a + r)`, with `language` equal to `detectLanguage` of the whole message
    - C2: for a tomorrow or day-after Day_Word in any case, an optional Filler_Word (`ko`, `at`, `کو`) and a text whose first token is not time-like, not a Day_Period, not a Filler_Word and does not start a relative duration, `parseReminder` returns `{kind:'clock', day, period:null, hour:9, minute:0}`
    - C3: for generated 1 to 5 word bodies with a Stop_Phrase as consecutive words, a first word that is not a non-STOP keyword, and either a Messaging_Word or phrase-only (random edge punctuation and emoji), `routeCommand(...).command === 'STOP'`
  - Run `npx vitest --run roman-urdu-gaps` in packages/brain on UNFIXED code
  - **EXPECTED OUTCOME**: The 3 gap probes, "mujhe madad chahiye", the overlap edges and the 3 properties FAIL. The 7 working probes and the 3 QUESTION cases pass
  - Document the counterexamples (for example "mujhe madad chahiye" routes QUESTION; "karao parson doctor" gives `no-time`; "mat bhejo" routes QUESTION) as a comment block at the top of the unit test file
  - Mark complete when the tests are written, run, and the failures are documented
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.5, 2.6, 2.9, 2.11, 3.14, 3.19, 3.20_

- [x] 2. Create the Legacy snapshot and write preservation property tests (BEFORE implementing the fix)
  - **Property 2: Preservation** - Inputs outside C route, parse and resolve exactly as the unfixed code
  - **IMPORTANT**: Follow observation-first methodology
  - Copy the unfixed `routeCommand` (with its private helpers), `parseReminder` and `stopKeywordCheck` verbatim into `packages/brain/src/legacy/router.legacy.ts`, `reminder.parse.legacy.ts` and `stopAliases.legacy.ts`. Do not export them from `index.ts`. Keep strict mode and no `any`
  - Observe on unfixed code: "mujhe bukhar hai kya karun" is QUESTION with the whole message as argument; "yaad mat bhejo" is REMIND; "yaad aaj doctor" and "yaad kal 25 doctor" are `no-time`; "bhejo mat" is QUESTION
  - `router.filler.property.test.ts`, Property 4: filler + non-alias word, lone filler and two leading fillers equal Legacy `routeCommand`, unless C3 holds
  - `router.preserve.property.test.ts`, Property 5: bodies where `isC1` and `isC3` are false (alias-first bodies, alias + filler, `band` after the first word, `anyText` unicode bodies) deep-equal Legacy `routeCommand`
  - `stopPhrase.property.test.ts`, Properties 6 and 7: bodies of 6 to 12 words with Stop_Phrases and Messaging_Words, and 1 to 5 word bodies with a Stop_Phrase but no Messaging_Word and not phrase-only, plus non-consecutive and non-phrase forms ("bhejo mat", "matbhejo"), equal Legacy `routeCommand` unless `isC1` holds. Assertions on `stopPhraseRule` itself are added in task 6.3, because the function does not exist yet
  - `reminder.parse.preserve.property.test.ts`, Property 9: every non-C2 argument from the existing reminder arbitraries, plus `aaj`/`آج`/`today` with no hour, Day_Word before an invalid time-like token, Day_Word before a Day_Period, Day_Word before a relative duration ("kal in 5 minutes x") and no Day_Word, deep-equals Legacy `parseReminder`
  - `stopAliases.parity.property.test.ts`, Property 8 (part one): `stopKeywordCheck_legacy(body)` implies `stopKeywordCheck(body)`, and `stopKeywordCheck(body)` implies `routeCommand(body).command === 'STOP'`
  - Each file is headed `// Feature: roman-urdu-gaps, Property N: ...`
  - Run `npm test` in packages/brain on UNFIXED code (Legacy equals current)
  - **EXPECTED OUTCOME**: All preservation tests PASS. Only task 1 tests fail
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.11, 3.12, 3.13, 3.14, 3.21, 3.22_

- [x] 3. Fix gap 1: skip one leading Filler_Token in the router

  - [x] 3.1 Add `FILLER_TOKENS` to `packages/brain/src/aliases.ts`
    - Frozen list `['mujhe', 'mujhay', 'please', 'plz', 'zara']` next to `ALIAS_TABLE`
    - Add a unit test that no Filler_Token is an `ALIAS_TABLE` key
    - Run `npx vitest --run aliases` in packages/brain until it passes
    - _Requirements: 2.3_

  - [x] 3.2 Split `routeFirstWord` in `packages/brain/src/router.ts`
    - Extract `keywordOf(token)`: emoji removal, trailing `.,!?:;` strip, lowercase
    - Extract `routeWords(text, language)`: the current body of `routeFirstWord`, unchanged
    - New `routeFirstWord`: if `keywordOf(firstWord(text).token)` is a Filler_Token, `rest !== ''`, and `keywordOf(firstWord(rest).token)` is an `ALIAS_TABLE` key, return `routeWords(rest, language)`; otherwise `routeWords(text, language)`. Skip one filler only. Detect language once on the whole input
    - _Bug_Condition: isC1(body) from design_
    - _Expected_Behavior: route like the message without the first word, language from the whole message (Property 1)_
    - _Preservation: Properties 4 and 5 from design_
    - _Requirements: 2.1, 2.2, 2.3, 2.5, 3.1, 3.2, 3.3, 3.4, 3.5_

  - [x] 3.3 Update `router.arbitraries.ts` and router unit tests
    - Add the Filler_Tokens to `EXCLUDED_WORDS`, so existing "plain word is QUESTION" properties do not meet the new rule by chance
    - Add unit cases to `router.unit.test.ts`: "Please, yaad 8pm namaz" and "PLZ help" route by the second word; "mujhe", "please!", "zara" and "please mujhe yaad 8pm namaz" stay QUESTION; "mujhe list" is LIST; "mujhe list karo" is QUESTION with argument "list karo"
    - Run `npm test` in packages/brain. All tests pass except the task 1 gap 2 and gap 3 cases
    - _Requirements: 2.1, 2.3, 3.2, 3.3_

- [x] 4. Fix gap 2: Day_Only reminder at 09:00 PKT

  - [x] 4.1 Add `readDayOnly` to `packages/brain/src/reminder.parse.ts`
    - Constant `DAY_ONLY_HOUR = 9`, with a comment linking requirement 2.6
    - `readDayOnly(tokens, i)`: `day = DAY_WORDS.get(wordAt(tokens, i))`; return null unless `day` is `tomorrow` or `dayAfter`. Let `j = skipFiller(tokens, i + 1)` and `next = wordAt(tokens, j)`. Return null if `isTimeLike(next)`, `PERIODS.has(next)`, or `readRelative(tokens, j)` is not null (the "kal in 5 minutes x" decision). Otherwise return `{ value: { kind: 'clock', day, period: null, hour: DAY_ONLY_HOUR, minute: 0 }, next: i + 1 }`
    - `readExpression`: `readRelative(...) ?? readDayClock(...) ?? readDayOnly(...)`. The existing trailing `skipFiller` drops `ko`, `at` or `کو`. The existing `no-text` path handles "yaad kal"
    - No new `TimeExpression` kind. The printer, `isValidTimeExpression`, `resolveDueTime`, `formatWhen` and the texts stay unchanged
    - _Bug_Condition: isC2(argument) from design_
    - _Expected_Behavior: clock 09:00 on the chosen day, due pkDayStart(t) + shift × DAY_MS + 9h (Property 2)_
    - _Preservation: Property 9 from design_
    - _Requirements: 2.6, 2.7, 2.9, 2.10, 3.6, 3.7, 3.8, 3.9, 3.10_

  - [x] 4.2 Update `reminder.parse.unit.test.ts`
    - Remove `'kal x'` from the `no-time` list (intentional change) and add a Day_Only block: "kal x", "kal ko doctor", "KAL doctor", "پرسوں ڈاکٹر" and "mujhe kal doctor" are ok at 09:00; "kal" and "kal ko" are `no-text`; "aaj doctor", "today x", "kal 25 doctor" and "kal shaam 25 x" stay `no-time`
    - Pin the decided edge: "kal in 5 minutes x" returns `no-time`
    - Add resolver cases at receive times 00:30, 08:59, 21:00 and 23:59 PKT: tomorrow gives the next calendar day 09:00 and day-after the second-next, never `past` or `too-far`
    - Run `npm test` in packages/brain. All tests pass except the task 1 gap 3 cases
    - _Requirements: 2.6, 2.7, 2.9, 2.10, 3.6, 3.8_

- [x] 5. Fix gap 3 in the brain: STOP phrase rule, filler STOP rule and asset v3

  - [x] 5.1 Add constants and rules to `packages/brain/src/stopAliases.ts`
    - Frozen `STOP_PHRASES` (`mat bhejo`, `mat bhejna`, `mat bhejein`, `mat bhejiye`, `مت بھیجو`), `MESSAGING_WORDS` (`msg`, `msgs`, `sms`, `message`, `messages`, `text`, `texts`, `میسج`, `پیغام`) and `STOP_PHRASE_MAX_WORDS = STOP_WORD_MAX_WORDS`
    - `stopPhraseRule(body)` built from small helpers `hasPhraseAt`, `findPhrase`, `isPhraseOnly`: false when empty, more than 5 words, or `wordCore(words[0])` is a non-STOP keyword; true when a phrase appears at consecutive core indexes and either a core is a Messaging_Word or the non-empty cores equal the phrase words
    - `fillerStopRule(body)`: `w0` (trailing `.,!?:;` stripped, lowercased) is a Filler_Token and `w1` (same strip) is in `STOP_ALIAS_LIST`. No emoji removal, so the one-way guarantee holds
    - `stopKeywordCheck`: `STOP_SET.has(keyword) || stopWordRule || fillerStopRule || stopPhraseRule` on `normalizeMessage(body)`
    - _Bug_Condition: isC3(body), and C1 with a STOP alias, from design_
    - _Expected_Behavior: STOP and stopKeywordCheck true (Property 3)_
    - _Preservation: Properties 6, 7 and 8 from design_
    - _Requirements: 2.4, 2.11, 2.13, 3.11, 3.12, 3.13, 3.20, 3.21, 3.22_

  - [x] 5.2 Apply the STOP rules after routing in `router.ts`
    - `routeCommand`: `if (routed.command !== 'STOP' && (stopWordRule(text) || stopPhraseRule(text))) return STOP(text)`. This line makes STOP win over the filler rule
    - _Requirements: 2.11, 2.13, 3.16_

  - [x] 5.3 Change the Stop_Asset to v3
    - `StopAliasAsset` gets `v: 3`, `fillerRule: { fillers }` and `phraseRule: { phrases, messagingWords }`. `phraseRule` reuses `wordRule.maxWords` and `wordRule.otherKeywords`. `stopAliasAsset()` still returns a fresh object
    - Update `stopAliases.unit.test.ts` to the v3 shape (intentional change). `stopAliases.script.test.ts` must still pass unchanged
    - _Requirements: 2.12_

  - [x] 5.4 Export the new names and add the parity fixture
    - `index.ts` exports `FILLER_TOKENS`, `STOP_PHRASES`, `MESSAGING_WORDS`, `stopPhraseRule` and `fillerStopRule`. Update `router.exports.test.ts` and `gateway.exports.test.ts`
    - Add the Stop_Phrase words and Messaging_Words to `EXCLUDED_WORDS` in `router.arbitraries.ts`
    - Create `packages/brain/fixtures/stop-parity.json`: a list of `{ "body", "stop" }` with all 10 Probe_Messages, every example in design.md, the existing Kotlin pass/fail lists from `StopKeywordCheckTest.kt`, and NFKC, emoji, ZWJ, NBSP, U+FEFF and Urdu-script variants
    - Add a brain unit test that every fixture case gives `stopKeywordCheck(body) === stop`
    - Add unit cases to `router.unit.test.ts`: "sms mat bhejiye", "mat bhejo", "Mat bhejein!", "مت بھیجو 🙏", "please band karo" are STOP; "please mat bhejo", "mujhe mat bhejo" and "bhai mujhe kal tak paise mat bhejo please" are QUESTION; "mujhe yaad mat bhejo" is REMIND with argument "mat bhejo"; "yaad mat bhejo" is REMIND
    - Run `npm test`, `npm run typecheck` and `npm run lint` in packages/brain until all pass
    - _Requirements: 2.4, 2.11, 2.12, 2.13, 3.12, 3.13, 3.20, 3.21, 3.22_

- [x] 6. Fix gap 3 on Android: Kotlin fallback v3, Gradle inputs, Kotlin and Jest tests

  - [x] 6.1 Update `StopAliasAsset.kt` and `StopKeywordCheck.kt`
    - In `apps/necromancer/android/app/src/main/java/dev/lazarus/necromancer/stop/StopAliasAsset.kt`: `SUPPORTED_VERSION = 3`. `parse` rejects any other `v`, requires `fillerRule.fillers`, `phraseRule.phrases` and `phraseRule.messagingWords` as non-empty string arrays, and each phrase to split into 2 or more words. A missing field returns null
    - `matches(body)`: `keyword in aliases || matchesRules(normalized)`, with NFKC and JS-whitespace trim once, then `matchesWordRule || matchesFillerRule || matchesPhraseRule`, step for step like the TS functions, using `JsWhitespace.split`, `wordCore` and `trimEnd { it in trailingPunctuation }`. No keyword literals in Kotlin
    - `StopKeywordCheck.kt`: change the KDoc from `v == 2` to `v == 3` only
    - _Requirements: 1.6, 2.4, 2.12, 2.13, 3.17_

  - [x] 6.2 Wire the parity fixture in `apps/necromancer/android/app/build.gradle`
    - Add `packages/brain/fixtures/stop-parity.json` to the `generateStopAliases` inputs
    - Pass `systemProperty "lazarus.stopParityPath", <absolute path>` to unit tests, next to `lazarus.stopAliasesPath`
    - _Requirements: 2.12_

  - [x] 6.3 Update `StopKeywordCheckTest.kt` and the necromancer Jest tests
    - Every `stop-parity.json` case gives `matches(body) == stop` against the real generated v3 asset
    - Move the version-replacement tests to `"v":3`. Assets with `"v":2` and `"v":4` are rejected and log one line. Assets missing `phraseRule` or `fillerRule` are rejected. The missing-asset test stays as it is
    - In `apps/necromancer/__tests__/docs.test.ts`, keep the export check (written JSON equals `stopAliasAsset()`) and add an assertion that the written asset has `v: 3`, `fillerRule` and `phraseRule`
    - In `stopPhrase.property.test.ts` (brain), add the direct `stopPhraseRule` assertions for Properties 6 and 7 now that the function exists
    - Run `./gradlew testDebugUnitTest` in apps/necromancer/android, `npx jest` in apps/necromancer and `npm test` in packages/brain until all pass
    - _Requirements: 1.6, 2.12, 2.13, 3.11, 3.17, 3.20, 3.21_

- [x] 7. Verify the fix against the exploration and preservation tests

  - [x] 7.1 Verify bug condition exploration tests now pass
    - **Property 1: Expected Behavior** - Filler before a command alias, Day_Only reminder and short Stop_Phrase opt-outs
    - **IMPORTANT**: Re-run the SAME tests from task 1. Do NOT write new tests
    - Run `npx vitest --run roman-urdu-gaps` in packages/brain
    - **EXPECTED OUTCOME**: All tests PASS (confirms the 3 gaps are fixed)
    - _Requirements: 2.1, 2.2, 2.4, 2.6, 2.11_

  - [x] 7.2 Verify preservation tests still pass
    - **Property 2: Preservation** - Inputs outside C route, parse and resolve exactly as the unfixed code
    - **IMPORTANT**: Re-run the SAME tests from task 2. Do NOT write new tests
    - Run `npm test` in packages/brain
    - **EXPECTED OUTCOME**: All tests PASS (confirms no regressions)
    - _Requirements: 3.1–3.14, 3.19–3.22_

- [x] 8. Write the remaining correctness property tests (fast-check)

  - [x] 8.1 Property test for filler routing
    - **Property 1: Filler before a command alias routes like the message without it** in `router.filler.property.test.ts`. Random filler casing and punctuation, any alias, random tails. When `a` is a STOP alias, the result is STOP and `stopKeywordCheck` is true
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5**

  - [x] 8.2 Property test for Day_Only resolution
    - **Property 2: Day_Only reminder resolves to 09:00 PKT on the right day** in `reminder.parse.dayonly.property.test.ts`, over `fc.integer` receive times across the year range used by the existing resolver tests, including 00:00–08:59 and 21:00–23:59 PKT. `resolveDueTime` equals `pkDayStart(t) + shift × DAY_MS + 9 h`, never `past` or `too-far`, `formatWhen` ends in ` 9:00`, and no text gives `no-text`
    - **Validates: Requirements 2.6, 2.7, 2.8, 2.9, 2.10**

  - [x] 8.3 Property test for short Stop_Phrase opt-outs
    - **Property 3: Short Stop_Phrase opt-outs are STOP** in `stopPhrase.property.test.ts`, including bodies that also match C1 (STOP wins)
    - **Validates: Requirements 2.11, 2.13**

  - [x] 8.4 Property test for Kotlin asset parity
    - **Property 8: Kotlin asset parity and the one-way guarantee** in `stopAliases.parity.property.test.ts`. A TS `assetInterpreter` reads only `JSON.parse(JSON.stringify(stopAliasAsset()))` and mirrors `StopAliasAsset.kt`. It equals `stopKeywordCheck` for every body. Extend the existing Property 36 soundness generators with filler and phrase bodies
    - **Validates: Requirements 2.12, 2.13, 3.17**

  - [x] 8.5 Property test for the parser round trip
    - **Property 9: Time_Parser outside C2 is unchanged and the round trip holds**. Assert in `reminder.parse.preserve.property.test.ts` that every `ok` result, Day_Only ones included, passes `isValidTimeExpression`. Keep `reminder.print.roundtrip.property.test.ts` unchanged and passing
    - **Validates: Requirements 3.10**

  - [x] 8.6 Property test for SMS part limits
    - **Property 10: Fixed texts stay within SMS part limits**. For every Language, Help_Text and every usage hint fit 1 SMS part, Time_Help_Text fits 1 or 2 parts, and every Reminder_Set_Text for a Day_Only due time stays within the 3-part cap (GSM-7 160/153, UCS-2 70/67 via the sms-rules splitter). Add the Day_Only Reminder_Set_Text case in every language to `reminder.texts.unit.test.ts`, and add "yaad karao parson doctor" giving "Reminder 1 set for 30 Nov 9:00 Pakistan time. LIST shows all, CANCEL 1 removes it." Re-run `singlepart.property.test.ts`, `maxparts.property.test.ts`, `reminder.texts.*` and `gateway.texts.unit.test.ts`
    - **Validates: Requirements 2.8, 3.18**

  - [x] 8.7 Pipeline STOP tests
    - Extend `gateway.pipeline.stopwins.property.test.ts` and `reminder.delivery.stopwins.property.test.ts` generators with filler + STOP alias and Stop_Phrase bodies. After "mujhe msg mat bhejo", nothing (reminders included) goes to that number until START, then the Welcome_Back_Text. STOP through these forms records the opt-out, makes no AI call and never stores the body
    - Run `npm test`, `npm run typecheck` and `npm run lint` in packages/brain until all pass
    - **Validates: Requirements 3.15, 3.16**

- [x] 9. Checkpoint - Ensure all tests pass
  - Run `npm test` in packages/brain, `npx jest` in apps/necromancer and `./gradlew testDebugUnitTest` in apps/necromancer/android. Ensure all pass, and ask the user if questions arise

- [x] 10. Re-run the 10 Probe_Messages through the lazarus-brain MCP tools
  - Call `route_command` on each Probe_Message, and `parse_reminder` on each REMIND argument, with `receivedAt` 2026-11-28T15:00:00+05:00
  - Present a before/after table. Before values come from the journal entry: tomorrow 09:00, 15:10, 18:00, STOP, QUESTION, SCAM, HELP, then QUESTION, `no-time`, not STOP for the 3 gaps
  - The 7 that worked give the same result. The 3 gaps are now REMIND (20:00), REMIND (2026-11-30 09:00) and STOP
  - _Requirements: 2.1, 2.6, 2.11, 3.19_

- [x] 11. Run the full test suites
  - `npm test` at the repo root (brain and crypt), `npx jest` in apps/necromancer, `./gradlew testDebugUnitTest` in apps/necromancer/android and `npm test` in tools/mcp. All must pass. Brain typecheck and lint stay clean
  - _Requirements: 3.10, 3.17, 3.18, 3.19_

- [x] 12. Append a dated entry to docs/kiro-journal.md
  - Describe the 3 fixes, the "kal in 5 minutes x" stays `no-time` decision, the Stop_Asset v3 change, the before/after table from task 10 and the test counts from task 11

- [x] 13. Commit the work
  - Stage specific files by name (brain sources, legacy snapshot, tests, `packages/brain/fixtures/stop-parity.json`, Kotlin sources and tests, `build.gradle`, necromancer Jest test, the spec files, docs/kiro-journal.md). Do not use `git add -A`
  - `git commit -m "spec 8: roman-urdu-gaps"`. Do NOT push

## Notes

- Task 1 tests are expected to fail until task 7. Every other task ends with its tests passing.
- design.md item 15 left "kal in 5 minutes x" open. The user decided it stays `no-time`. Task 4.1 implements this and task 4.2 pins it with a unit test. design.md was not edited.
- The Legacy snapshot in `packages/brain/src/legacy/` is test-only and is not exported from `index.ts`.
