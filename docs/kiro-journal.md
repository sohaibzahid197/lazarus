# Kiro journal

Short notes on how Kiro was used. This becomes the Kiro write-up and blog.

## 2026-11-09
- Wrote steering files first (product, tech, sms-rules, design) so every spec starts with the same rules.
- `sms-rules.md` and `design.md` use fileMatch inclusion so they load only for the brain package and the apps.

## 2026-11-09 (later)
- Created the bare React Native 0.88 Android shell for `apps/necromancer` with the RN CLI (boilerplate only; features will come from Kiro specs).
- Confirmed the gateway phone: Android 15 (SDK 35), MIUI/HyperOS, Jazz SIM in slot 1. Debug build installs over USB.
- Note for sms-gateway spec: Xiaomi needs autostart and battery "No restrictions" for the foreground service.

## 2026-11-09: Spec 1, sms-message-splitter (requirements-first)
- Kiro wrote 9 EARS requirements from the steering file `sms-rules.md`.
- Kiro caught on its own that "…" is a UCS-2 character and would drop an English reply to the 70-char limit; we switched the truncation marker to GSM-7 "...".
- Design phase: Kiro web-searched GSM 03.38 and cited sources; 10 correctness properties for fast-check.
- Review fix: joinSms strips part prefixes only for multi-part messages, so a single reply starting with "(1/2) " round-trips unchanged.
- All test tasks made required (Kiro had marked them optional).

## Spec 2: brain-command-router
- Kiro built the pure router (types, normalizer, 18-alias table, language detector, printer) from 15 correctness properties; 172 tests pass, including fast-check property tests at 100+ runs and a STOP-always-wins property.
- ESLint now bans `any` and restricts Date, console, fetch and Math.random in the router modules, so purity is enforced at lint time.
## Spec 3: ai-answer-service
- Kiro built the Answer_Service (answerQuestion, checkScam) with an injectable AI client, 24 h LRU cache, quota cache re-check, redaction and a Gemini free-tier adapter isolated in `gemini.entry.ts`; 691 tests pass across 30 correctness properties.
- Property tests caught two real bugs: a nested referral re-forming after whitespace collapse (fixed by looping removal) and `stripMarkdown` leaving a lone list marker.
## Spec 4: necromancer-sms-gateway
- Kiro ran the spec in orchestrator mode: 110 of 126 tasks done by parallel sub-agents (up to 5 at a time). Brain Gateway_Module (pipeline, rate limit, daily cap, STOP list, pending stops, heartbeat), Kotlin native side (SQLite store, encrypted key store, SMS receive and send with retry, foreground service, boot watchdog, HyperOS settings intents) and the JS loop glue are in.
- 39 correctness properties for the gateway, including STOP always wins, the AI never sees sender data, and bodies never reach stored data. Brain: 1006 tests; Necromancer Jest: 185; Kotlin JVM: 81. The debug APK builds and bundles JS so it runs without Metro.
- Kotlin never keeps its own STOP keyword list: Gradle generates `stop_aliases.json` from the brain router at build time, and a property test proves the Kotlin fallback check can only fire when the router also says STOP.
- Open spec questions settled and written back into requirements/design (D1–D7): no retry after an "other" send error, retries resend all parts, paused non-STOP messages count as ignored, a capped Slow_Down_Text is `send-capped`, unreadable state holds replies, an unreadable paused flag counts as not paused, and Settings_Screen changes reach the running loop through `settingsSync` without a service restart.
- Found a flaky ai-answer-service property (Property 6, 1 in ~20k runs): Arabic presentation forms in filler text (U+FC20 U+FC0B) NFKC-normalize to "صحتج", which contains the health keyword, so a "money" question became "health". Fixed the generator to check filler after normalization; 60k runs and 5 full runs pass.
- The repo secret scan caught an `AIza…`-shaped fixture in a new Jest test; replaced with a neutral string.
- Second round finished the other tasks. Settings_Screen saves now reach the running loop through `settingsSync`, so no service restart is needed. The Setup, Main and Settings screens, App.tsx and index.js are wired. New tests cover the loop, the paused path, the source guards, the screens, the setup and key flow, the README and the stop alias export. The settingsSync "stops listening" test now waits on conditions instead of counting microtasks.
- Final checks: brain 1006 tests (122 files), typecheck and lint clean; Necromancer Jest 266 tests (23 suites), tsc clean, lint 0 errors, release JS bundle builds; Kotlin JVM 81 tests, 0 failures; `assembleDebug` builds `app-debug.apk`.
- Still to do: task 26, the manual checklist on the Xiaomi phone (Android 15, HyperOS).
## Spec 5: sms-reminders
- Kiro ran the spec in orchestrator mode again, with parallel sub-agents on independent tasks.
- Brain: the router now sends LIST and CANCEL to reminders. A Time_Parser reads English, Roman Urdu and Urdu-script times, a Pakistan_Time resolver turns them into instants, and a printer round-trips parsed times.
- Brain: reminder store, pipeline and delivery decision. STOP always wins at delivery time, and each due reminder is handed off to the send queue exactly once. A fixed wire format carries reminders between JS and Kotlin.
- Kotlin: schema v2 migration adds reminder storage inside a savepoint. One exact (or inexact, when exact alarms are not allowed) alarm is kept armed, with boot and alarm receivers.
- Android ends the whole `onUpgrade` transaction on any statement starting with "ROL", so a plain `ROLLBACK TO` broke the savepoint. We send `;ROLLBACK TO` instead: Android treats it as an ordinary statement and SQLite skips the empty one.
- The scheduler never re-arms sooner than 5 s, or 15 min while paused, so a reminder that cannot be delivered does not cause a tight alarm loop.
- JS: a NativeReminders module, a reminder runner and a loop work item. Main_Screen shows a reminder count row and a banner when exact alarms are off.
- Spec change: the Reminder_Text limit is now 140 UTF-16 code units, not 140 code points. Property 28 found that 140 emoji would need 4 SMS parts; the new limit keeps the delivery text in 1 to 3 parts.
- Spec change: design Property 6 reworded, because "minute" plus "s" (= "minutes") is still a valid unit.
- Spec change: `CANCEL ۱00` replies in Urdu, since Extended Arabic-Indic digits count as Urdu script. Which slot is cancelled does not change.
- Spec change: when the Reminder_Store cannot be read, every REMIND, LIST and CANCEL, bare ones included, gets the Reminders_Unavailable_Text.
- Final checks: brain 1299 tests (170 files), typecheck and lint clean; Necromancer Jest 344 tests (27 suites), passed 3 runs in a row, tsc clean, lint 0 errors (9 warnings); Kotlin JVM 113 tests (16 classes), 0 failures, fresh run; `assembleDebug` builds `app-debug.apk`.
## Spec 6: crypt-ouija-simulator
- Kiro ran the spec in orchestrator mode: 125 tasks with up to 5 parallel sub-agents. One sub-agent call failed with a network error (EADDRNOTAVAIL) and was retried.
- New `apps/crypt` Next.js 16 app for the Vercel free tier. The Ouija simulator is a browser phone with a T9 keypad (the decoder is a fold of one step function and the encoder round-trips), keyboard input, Part_Badges, reply parts dripped 700 ms apart and heartbeat states with text labels.
- `POST /api/ouija` runs the real brain pipeline on a Session_Snapshot the browser holds. The server keeps no session state, only a per-IP limit of 30 requests per 10 minutes. Reminders are delivered by the browser asking the server when they fall due.
- Privacy: the fictional Simulator_Number (+999, an unassigned country code) never leaves the server, and every reply and Reminder_Text is redacted and masked. Source guards, a client-bundle scan built with a fake key and a Playwright privacy spec check the served output.
- The Crypt dashboard is a static server component: how it works, commands, demo counters, a masked sample conversation and a heartbeat legend.
- Property 15 found two unreachable start states in the test data, not app bugs: a day count already at the 1,000,000 cap, and 120 receive times bunched together. We chose to start those tests from reachable states (Requirement 8.7) instead of clamping in the printer.
- axe found a real bug: the keypad's visible labels were not part of the keys' accessible names (WCAG 2.5.3). Keys now show spaced letters, and `*` and `#` show "case" and "numbers".
- Open spec notes: the scrollable message thread adds one tab stop before the Compose_Field that 16.1 does not list; 4.7 says same-key characters are 1,000 ms apart, but the encoder skips that gap after a `*`; the examples component lives in `ExampleList.tsx` because macOS clashes it with `examples.ts`; `useOuijaSession` owns the reducer instead of `OuijaSimulator`.
- Final checks: brain 1299 tests (170 files); crypt Vitest 342 tests (79 files); bundle scan 4 tests; Playwright 16 tests (smoke, a11y, privacy); lint and typecheck clean; `next build` succeeds without a key.
## Polish: judge fixes (2026-11-28)
- A seventh spec, `judge-fixes`, worked through the prize audit list.
- SCAM: the verdict is now exactly one label (LIKELY SCAM, UNSURE or LOOKS SAFE). A rule hit (PIN/OTP request, prize, urgent payment) forces LIKELY SCAM and skips Gemini. A bare "pin" is not a signal.
- Roman Urdu reminders: filler words like "yaad dilao" and "mujhe" are skipped, "baje" is accepted, and "parson" means the day after tomorrow. "9 baje" means the nearest 9:00 or 21:00; kal and parson give the morning time, aaj gives today only.
- STOP: a short message with the word `stop` anywhere is an opt-out ("please stop sending me messages", "stop😀"). band/بند stay first-word only, so "dukaan kab band hoti hai" is still a question. The stop asset moved to v2 for the Kotlin fallback.
- Simulator: the session limit is 10 Gemini replies and commands are free; the SMS gateway keeps 5 per hour. At the limit the web simulator answers with an in-character spirit line (web only) instead of a fake rate-limit SMS. Example buttons send on tap and sit in a scrollable row above the Message box on mobile.
- HELP no longer says "TRANSLATE coming soon", and replies are capped at 3 SMS parts.
- Source guard (1.3): the simulator's settings come from named constants, so the guard was not weakened.
- Flaky property tests got explicit timeouts, and the debug keystore is no longer tracked.
- Final checks, each suite 3 runs in a row: brain 1366 tests, crypt 369 Vitest + 20 Playwright, Necromancer Jest 344, Kotlin JVM 115, all passing; lint and typecheck clean.
## MCP: lazarus-brain server (2026-11-28)
- Added a local stdio MCP server in `tools/mcp` and registered it for Kiro in `.kiro/settings/mcp.json`. It exposes the real brain functions as tools: `route_command`, `split_sms`, `parse_reminder` and `scam_signal`. It calls no AI and needs no key, so it is free and safe to use while writing specs.
- An end-to-end test starts the server and calls every tool through a real MCP client (`cd tools/mcp && npm test`).
- First probe, 10 Roman Urdu messages as real users might send them (received 2026-11-28 15:00 PKT):
  - Worked (7): "yaad dilao kal subah 9 dawai" (tomorrow 09:00), "yaad 10 minute baad chai" (15:10), "yaad dilao shaam 6 baje dukaan" (18:00), "band karo" (STOP), "dukaan kab band hoti hai" (a question, not STOP), "dhoka aap ka inaam nikla hai pin bhejein" (SCAM), "madad chahiye" (HELP).
  - Gaps found (3): "mujhe yaad dilana 8pm namaz" is routed as a QUESTION because "mujhe" comes before the command word; "yaad karao parson doctor" has no hour, so it fails with no-time; "mujhe msg mat bhejo" is not an opt-out. These go into the next spec instead of being patched by hand.
## Spec 8: roman-urdu-gaps (2026-11-28)
- A bugfix spec for the 3 gaps from the MCP probe. Exploration tests were written first and failed on the old code. Preservation tests compare against a copy of the old router, parser and STOP check, kept test-only in `packages/brain/src/legacy/`.
- Gap 1, a filler word before a command: `FILLER_TOKENS` (mujhe, mujhay, please, plz, zara) in `aliases.ts`. The router skips one leading filler when the next word is a command word. The language is still detected on the whole message.
- Gap 2, a day with no hour: `readDayOnly` in `reminder.parse.ts`. "kal" or "parson" (tomorrow or the day after) with no time means 09:00 Pakistan time that day (`DAY_ONLY_HOUR = 9`). No new time kind was added, so the printer and resolver did not change.
- Decision: "kal in 5 minutes x" stays `no-time`. `readDayOnly` backs off when a relative time ("in 5 minutes", "2 ghante baad") follows the day word.
- Gap 3, "do not send" opt-outs: `stopPhraseRule` matches a stop phrase (mat bhejo, mat bhejna, mat bhejein, mat bhejiye, مت بھیجو) with a messaging word (msg, sms, message, text, میسج, پیغام and so on) or on its own, in 5 words or fewer, when the first word is not another command. `fillerStopRule` matches a filler plus a STOP word ("please band karo"). The STOP rules run after routing, so STOP wins over the filler rule. "paise mat bhejo?" and "pin mat bhejo" are still questions.
- Stop asset v3: it adds `fillerRule.fillers` and `phraseRule.{phrases,messagingWords}`. The Kotlin `StopAliasAsset.kt` accepts only v3 and follows the same steps as the TS rules, still with no keyword list of its own. A shared fixture, `packages/brain/fixtures/stop-parity.json` (106 cases), runs in both the brain and the Kotlin tests; `build.gradle` passes its path as `lazarus.stopParityPath`.
- Intentional change: "please stop sending me so many messages now" moved from the Kotlin reject list to the pass list, because of the filler STOP rule.
- The 10 probe messages again (received 2026-11-28 15:00 PKT):

| # | Message | Before | After |
|---|---------|--------|-------|
| 1 | yaad dilao kal subah 9 dawai | REMIND, 2026-11-29 09:00 | same |
| 2 | yaad 10 minute baad chai | REMIND, 15:10 | same |
| 3 | yaad dilao shaam 6 baje dukaan | REMIND, 18:00 | same |
| 4 | band karo | STOP | same |
| 5 | dukaan kab band hoti hai | QUESTION | same |
| 6 | dhoka aap ka inaam nikla hai pin bhejein | SCAM | same |
| 7 | madad chahiye | HELP | same |
| 8 | mujhe yaad dilana 8pm namaz | QUESTION | REMIND, 2026-11-28 20:00, text "namaz" |
| 9 | yaad karao parson doctor | REMIND, no-time | REMIND, 2026-11-30 09:00, text "doctor" |
| 10 | mujhe msg mat bhejo | QUESTION (not STOP) | STOP |

- How the "after" column was made: the running MCP server was started before the fix and still served the old brain from Node's module cache. It needs a reconnect or an IDE restart. So the "after" values come from calling the server's own handlers (`routeTool`, `reminderTool` in `tools/mcp/server.ts`) directly, not through the live server.
- Final checks: brain 1657 tests (182 files), typecheck and lint clean; crypt 369 tests (84 files); Necromancer Jest 344 tests (27 suites); Kotlin JVM 117 tests (16 classes); tools/mcp 2 tests. All pass.
- Open notes:
  - Probes 8 and 10 are detected as English. This did not change with the fix and was out of scope.
  - "yaad karao parson doctor" is detected as Roman Urdu, so its real reply is "Yaad dahani 1 lag gayi: 30 Nov 9:00 Pakistan waqt. ...". The English example in requirement 2.8 is the `en` text.
  - Follow-up: the `generateStopAliases` inputs in `build.gradle` do not list `packages/brain/src/normalize.ts`.
