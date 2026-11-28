# Roman Urdu Gaps Bugfix Design

## Overview

The lazarus-brain MCP probe (docs/kiro-journal.md, "MCP: lazarus-brain server") found three Roman Urdu gaps in the brain:

1. **Leading filler.** `routeCommand` decides on the first word only, so "mujhe yaad dilana 8pm namaz" and "mujhe madad chahiye" become QUESTION and go to Gemini.
2. **Day word with no hour.** `parseReminder` needs a time after `kal` or `parson`, so "yaad karao parson doctor" fails with `no-time`.
3. **"Do not send" opt-outs.** The STOP word rule only knows `stop`, so "mujhe msg mat bhejo" is not an opt-out. This breaks the spirit of "STOP always wins".

The fix has four small, additive parts:

- **Filler skip in the router.** When the first word is a Filler_Token and the next word is a command alias, the router routes the rest of the message, as if the filler were not there.
- **Day_Only fallback in the Time_Parser.** When a tomorrow or day-after Day_Word is not followed by any time, the parser returns `clock` 09:00 on that day. No new `TimeExpression` kind, so the printer, `isValidTimeExpression`, `resolveDueTime`, `formatWhen` and the texts stay as they are.
- **STOP phrase rule.** A new pure rule `stopPhraseRule`, used by both the router and the reference model `stopKeywordCheck`.
- **Stop_Asset v3.** The asset carries the Stop_Phrases, Messaging_Words and Filler_Tokens. The Kotlin fallback accepts only v3 and applies the same steps as `stopKeywordCheck`.

**Precedence (explicit).** When a message matches the STOP phrase rule (C3) and the filler rule (C1), STOP wins. `routeCommand` applies the STOP word rule and the STOP phrase rule after first-word routing, and any non-STOP result is replaced by STOP when either rule holds. For example, "mujhe yaad msg mat bhejo" is STOP even though the filler rule alone would give REMIND. This is a direct consequence of C3 (its first word `mujhe` is not a non-STOP command keyword) and of the product rule "STOP always wins".

**Strict phrase-only.** A Filler_Token plus a Stop_Phrase with no Messaging_Word is not STOP. "please mat bhejo" stays QUESTION, and "mujhe yaad mat bhejo" routes as REMIND with argument "mat bhejo", exactly like "yaad mat bhejo".

## Glossary

- **Bug_Condition (C)**: the union of C1, C2 and C3 from bugfix.md. C1 is a leading Filler_Token before a command alias. C2 is a Day_Only reminder. C3 is a short message with a Stop_Phrase plus a Messaging_Word, or a Stop_Phrase-only message.
- **Property (P)**: the correct result for inputs in C. C1 inputs route like the message without the filler. C2 inputs resolve to 09:00 PKT on the chosen day. C3 inputs route as STOP, and the Kotlin fallback agrees.
- **Preservation**: every input outside C routes, parses and resolves exactly as the unfixed code does. Fixed texts keep their SMS part limits, and the print/parse round trip still holds.
- **F / F'**: the unfixed and the fixed `routeCommand`, `parseReminder` and `stopKeywordCheck`.
- **Legacy snapshot**: a test-only verbatim copy of the unfixed `routeCommand`, `parseReminder` and `stopKeywordCheck`, kept under `packages/brain/src/legacy/`. Preservation properties compare F' against it. It is not exported from `index.ts`.
- **`routeCommand`**: `packages/brain/src/router.ts`. Normalizes, detects language, routes by first word, then applies the STOP rules.
- **`routeFirstWord`**: the private first-word routing in `router.ts`.
- **`firstWord`**: the helper in `router.ts` that returns the first word with emoji removed and skips emoji-only words.
- **`stopWordRule` / `stopKeywordCheck` / `wordCore`**: `packages/brain/src/stopAliases.ts`. `stopKeywordCheck` is the reference model of the Kotlin fallback.
- **`stopAliasAsset()`**: `stopAliases.ts`. Its value is written to `stop_aliases.json` by `packages/brain/scripts/export-stop-aliases.ts`, called by the Gradle task `generateStopAliases`.
- **`StopAliasAsset.kt` / `StopKeywordCheck.kt`**: `apps/necromancer/android/app/src/main/java/dev/lazarus/necromancer/stop/`. They parse the asset and implement the paused-path fallback.
- **`parseReminder` / `readExpression` / `readDayClock`**: `packages/brain/src/reminder.parse.ts`.
- **`resolveDueTime`**: `packages/brain/src/reminder.resolve.ts`. **`formatWhen`**: `packages/brain/src/reminder.clock.ts`. **`printTimeExpression` / `isValidTimeExpression`**: `packages/brain/src/reminder.print.ts`.
- **Filler_Token, Command alias, Stop_Phrase, Messaging_Word, Stop_Phrase-only message, Day_Only reminder, Stop_Asset, Probe_Messages**: as defined in bugfix.md.
- **Probe time**: 2026-11-28T15:00:00+05:00 (epoch ms `Date.parse('2026-11-28T10:00:00Z')`).

## Bug Details

### Bug Condition

All three gaps come from rules that are missing in the code, not from wrong arithmetic:

- `routeFirstWord` looks up only `firstWord(text).token` in `ALIAS_TABLE`. No step skips a filler word.
- `readExpression` tries `readRelative` and `readDayClock` only. `readDayClock` returns null when no clock part follows the Day_Word, so `parseReminder` returns `no-time`.
- `stopWordRule` matches single STOP words (`stop`) only. No rule matches the two-word phrase `mat bhejo`, and the Stop_Asset v2 has no data for one.

**Formal Specification:**

```
FILLER_TOKENS    = {mujhe, mujhay, please, plz, zara}
STOP_PHRASES     = {"mat bhejo", "mat bhejna", "mat bhejein", "mat bhejiye", "مت بھیجو"}
MESSAGING_WORDS  = {msg, msgs, sms, message, messages, text, texts, میسج, پیغام}
TOMORROW_DAYS    = {kal, کل, tomorrow, parson, parso, parsoon, parsun, پرسوں}

FUNCTION keywordOf(token)            // the router's existing first-word rule
  RETURN lowercase(stripTrailing(removeEmoji(token), ".,!?:;"))

FUNCTION isC1(body)
  text := normalizeMessage(body)
  (t1, rest) := firstWord(text)
  (t2, _)    := firstWord(rest)
  RETURN keywordOf(t1) IN FILLER_TOKENS
         AND rest != ""
         AND keywordOf(t2) IN keys(ALIAS_TABLE)

FUNCTION isC2(argument)               // argument = routed REMIND argument
  tokens := lowercase whitespace tokens of argument
  i := index after skipLeadWords(tokens) and one optional Filler_Word
  j := index after tokens[i] and one optional Filler_Word
  next := tokens[j]
  RETURN tokens[i] IN TOMORROW_DAYS
         AND readDayClock(tokens, i) = null
         AND NOT isTimeLike(next)
         AND next NOT IN Day_Period words
         AND readRelative(tokens, j) = null

FUNCTION isC3(body)
  words := whitespace split of normalizeMessage(body)
  cores := [wordCore(w) FOR w IN words]
  RETURN 1 <= length(words) <= 5
         AND cores[0] NOT IN NON_STOP_KEYWORDS
         AND some Stop_Phrase p appears as consecutive entries of cores
         AND (some core IN MESSAGING_WORDS
              OR nonEmpty(cores) = split(p))   // Stop_Phrase-only

FUNCTION isBugCondition(input)
  INPUT: input of type { body: string, receivedAt: epoch ms }
  OUTPUT: boolean
  RETURN isC3(input.body)
         OR isC1(input.body)
         OR (routeCommand(input.body).command = REMIND
             AND isC2(routeCommand(input.body).argument))
END FUNCTION
```

`isC3` is checked first because STOP wins on overlap.

### Examples

At the Probe time:

- "mujhe yaad dilana 8pm namaz". Actual: QUESTION, sent to the AI. Expected: REMIND with argument "dilana 8pm namaz", due 2026-11-28 20:00 PKT, text "namaz".
- "mujhe madad chahiye". Actual: QUESTION. Expected: HELP with argument "chahiye", language Roman Urdu.
- "zara band karo". Actual: QUESTION, and the Kotlin fallback returns false. Expected: STOP, and the Kotlin fallback returns true.
- "yaad karao parson doctor". Actual: `no-time`, so the time help text is sent. Expected: due 2026-11-30 09:00 PKT, text "doctor", Reminder_Set_Text "Reminder 1 set for 30 Nov 9:00 Pakistan time. ...".
- "yaad kal ko doctor". Actual: `no-time`. Expected: tomorrow 09:00, text "doctor" (the `ko` is dropped).
- "mujhe msg mat bhejo". Actual: QUESTION. Expected: STOP, and the Kotlin fallback returns true.
- "Mat bhejein!" and "مت بھیجو 🙏". Actual: QUESTION. Expected: STOP (Stop_Phrase-only).
- Edge, "yaad kal". Expected: `no-text` with the REMIND usage hint, not `no-time`.
- Edge, "yaad kal 25 doctor". Expected: still `no-time` (3.8).
- Edge, "mujhe yaad msg mat bhejo". Expected: STOP, because STOP wins over the filler rule.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**

- A message whose first word is a command alias routes exactly as today, including when its second word is a Filler_Token (3.4, 3.13).
- A Filler_Token followed by a non-alias, a lone Filler_Token, and two leading Filler_Tokens all stay QUESTION with the whole message as argument (3.1, 3.2, 3.3).
- `band` and `بند` stay first-word-only STOP aliases, so "dukaan kab band hoti hai" is QUESTION (3.14).
- REMIND with `aaj`, `آج` or `today` and no hour, with no Day_Word and no time, or with a Day_Word followed by an invalid time-like token stays `no-time` (3.6, 3.8, 3.9).
- Every REMIND with a Day_Word followed by a clock, a period hour, `H baje` or a Day_Period alone parses and resolves as today (3.7).
- Print/parse round trip, and `isValidTimeExpression` on every parser output (3.10).
- Messages over 5 words are never STOP because of a Stop_Phrase. Non-consecutive or non-phrase forms ("bhejo mat", "matbhejo") are unchanged. So are short Stop_Phrase messages with no Messaging_Word that are not phrase-only ("paise mat bhejo?", "pin mat bhejo", "please mat bhejo") (3.11, 3.12, 3.20, 3.21, 3.22).
- STOP handling: opt-out recorded, no AI call, body never stored, nothing sent until START, then Welcome_Back_Text (3.15, 3.16).
- A missing, unreadable or wrong-version asset makes the Kotlin check return false and log one line (3.17).
- Fixed texts keep their part limits, and no fixed text changes (3.18).
- The 7 working Probe_Messages give the same result (3.19).

**Scope:**

All inputs where `isBugCondition` is false must give the same result as the Legacy snapshot. This includes:

- Every message whose normalized first word is not a Filler_Token, unless C3 holds.
- Every REMIND argument that is not a Day_Only reminder.
- Every body for which the old `stopKeywordCheck` was true (the new check is a superset).

## Hypothesized Root Cause

1. **First-word-only routing.** `routeFirstWord` (router.ts) calls `ALIAS_TABLE.get(keyword)` on the first token and falls back to QUESTION. Nothing knows about polite or pronoun lead words. The Time_Parser has its own `LEAD_WORDS` (`mujhe`, `dilao`, ...), but they apply only after the REMIND keyword.

2. **No default time for a bare Day_Word.** `readDayClock` (reminder.parse.ts) reads `dayWord? F? clockPart` and returns null when `clockPart` is missing. The grammar has no Day_Word-only form. The unit test `'kal x' gives no-time` (reminder.parse.unit.test.ts) records this as intended v1 behavior, and that test case must change.

3. **STOP word rule is single-word.** `stopWordRule` (stopAliases.ts) checks `WORD_STOP_SET` (`stop` only) per word. A two-word phrase cannot match, and Messaging_Words do not exist anywhere.

4. **Asset v2 has no fields for the new data.** `StopAliasAsset.parse` (Kotlin) reads only `aliases`, `trailingPunctuation`, `stopMarker` and `wordRule`, and rejects any `v` other than 2. Kotlin keeps no keyword literals by design, so the fallback cannot learn new STOP forms without a new asset version.

## Correctness Properties

Property 1: Bug Condition - Filler before a command alias routes like the message without it

_For any_ message `f + " " + a + r`, where `f` is a Filler_Token with any letter case and optional trailing `.,!?:;`, `a` is any command alias and `r` is any tail, and neither `stopWordRule` nor `stopPhraseRule` holds for the normalized message, the fixed `routeCommand` SHALL return the same `command`, `argument` and `argumentMissing` as `routeCommand(a + r)`, with `language` equal to `detectLanguage` of the whole message. When `a` is a STOP alias, the result SHALL be STOP and `stopKeywordCheck` SHALL be true.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5**

Property 2: Bug Condition - Day_Only reminder resolves to 09:00 PKT on the right day

_For any_ receive time `t` (including 00:00 to 08:59 and 21:00 to 23:59 PKT), any tomorrow or day-after Day_Word in any case, an optional Filler_Word (`ko`, `at`, `کو`) and a Reminder_Text whose first token is not time-like, not a Day_Period and not a Filler_Word, and from which `readRelative` reads nothing, `parseReminder` SHALL return `{kind:'clock', day, period:null, hour:9, minute:0}` with that text. `resolveDueTime` SHALL return `pkDayStart(t) + shift × DAY_MS + 9 h`, with shift 1 for tomorrow and 2 for day-after. That value is never `past` or `too-far`, and `formatWhen` of it ends in ` 9:00`. With no text, the result SHALL be `no-text`.

**Validates: Requirements 2.6, 2.7, 2.8, 2.9, 2.10**

Property 3: Bug Condition - Short Stop_Phrase opt-outs are STOP

_For any_ message of 1 to 5 words that contains a Stop_Phrase as consecutive whole words (any case, any punctuation or emoji at word edges), whose first word core is not a non-STOP command keyword, and that has a Messaging_Word or is Stop_Phrase-only, the fixed `routeCommand` SHALL return STOP and `stopKeywordCheck` SHALL return true. This holds when the message also matches C1 (STOP wins).

**Validates: Requirements 2.11, 2.13**

Property 4: Preservation - Filler before a non-alias never changes routing

_For any_ message whose first word is a Filler_Token and whose next word is not a command alias, or that has two leading Filler_Tokens, or that is only a Filler_Token, the fixed `routeCommand` SHALL equal the Legacy snapshot `routeCommand`, unless C3 holds.

**Validates: Requirements 3.1, 3.2, 3.3, 3.21**

Property 5: Preservation - Routing outside C is unchanged

_For any_ body where `isC1` and `isC3` are false, the fixed `routeCommand` SHALL deep-equal the Legacy snapshot `routeCommand`. This covers bodies whose first word is a command alias, bodies with `band` after the first word, and all-random unicode bodies.

**Validates: Requirements 3.4, 3.5, 3.13, 3.14, 3.19**

Property 6: Preservation - STOP phrases never fire on long messages

_For any_ body of more than 5 whitespace words, including ones with Stop_Phrases and Messaging_Words, `stopPhraseRule` SHALL be false. The fixed `routeCommand` SHALL equal the Legacy snapshot unless `isC1` holds.

**Validates: Requirements 3.11**

Property 7: Preservation - Phrase without a Messaging_Word, and not phrase-only, is never STOP by the phrase rule

_For any_ 1 to 5 word body with a Stop_Phrase but no Messaging_Word, and not Stop_Phrase-only (for example a Filler_Token or any non-messaging word plus the phrase), `stopPhraseRule` SHALL be false. The same holds for any body with `mat` and a verb form that are not consecutive or not a Stop_Phrase. In both cases the fixed `routeCommand` SHALL equal the Legacy snapshot unless `isC1` holds.

**Validates: Requirements 3.12, 3.20, 3.21, 3.22**

Property 8: Preservation - Kotlin asset parity and the one-way guarantee

_For any_ body, an interpreter that reads only the JSON round trip of `stopAliasAsset()` (the same steps as `StopAliasAsset.kt`) SHALL return exactly `stopKeywordCheck(body)`. `stopKeywordCheck(body)` true SHALL imply `routeCommand(body).command === 'STOP'`. `stopKeywordCheck` SHALL be true for every body for which the Legacy snapshot check was true.

**Validates: Requirements 2.12, 2.13, 3.17**

Property 9: Preservation - Time_Parser outside C2 is unchanged and the round trip holds

_For any_ REMIND argument that is not a Day_Only reminder, the fixed `parseReminder` SHALL deep-equal the Legacy snapshot `parseReminder`. This includes `aaj`/`today` with no hour, a Day_Word before an invalid time-like token, a Day_Word before a Day_Period, and no Day_Word at all. For any valid Time_Expression `e`, `parseReminder(printTimeExpression(e) + " " + text)` SHALL return `e`, and every `ok` parser result SHALL pass `isValidTimeExpression`.

**Validates: Requirements 3.6, 3.7, 3.8, 3.9, 3.10**

Property 10: Preservation - Fixed texts stay within SMS part limits

_For any_ Language, Help_Text and every usage hint SHALL fit 1 SMS part, Time_Help_Text SHALL fit 1 or 2 parts, and every Reminder_Set_Text, including those for Day_Only due times, SHALL stay within the 3-part hard cap. Part counts use the sms-rules splitter (GSM-7 160/153, UCS-2 70/67).

**Validates: Requirements 2.8, 3.18**

## Fix Implementation

### Changes Required

**File**: `packages/brain/src/aliases.ts`

1. **Add `FILLER_TOKENS`**: a frozen list `['mujhe', 'mujhay', 'please', 'plz', 'zara']`. It sits next to `ALIAS_TABLE` because it is a router concept. A unit test asserts that no Filler_Token is an `ALIAS_TABLE` key.

**File**: `packages/brain/src/router.ts`

**Function**: `routeFirstWord` (split into two small functions)

2. **Extract `routeWords(text, language)`**: the current body of `routeFirstWord`, unchanged.
3. **New `routeFirstWord`**: reads `firstWord(text)`. If `keywordOf(token)` is a Filler_Token, `rest !== ''`, and `keywordOf(firstWord(rest).token)` is an `ALIAS_TABLE` key, it returns `routeWords(rest, language)`. Otherwise it returns `routeWords(text, language)`. Only one filler is skipped. Language is still detected once on the whole input (2.5). The LIST and CANCEL strict-form fallback inside `routeWords(rest)` uses `rest` as the QUESTION argument, which is "the same message with the first word removed" (2.1).
4. **Extract `keywordOf(token)`**: emoji removal, trailing punctuation strip and lowercase, shared by both lookups.
5. **STOP rules after routing**: `routeCommand` becomes `if (routed.command !== 'STOP' && stopRulesHold(text)) return STOP(text)`, where `stopRulesHold = stopWordRule(text) || stopPhraseRule(text)`. This one line is where STOP beats the filler rule.

**File**: `packages/brain/src/stopAliases.ts`

6. **Constants**: `STOP_PHRASES` (the 5 phrases, single-spaced), `MESSAGING_WORDS` (the 9 words), and `STOP_PHRASE_MAX_WORDS = STOP_WORD_MAX_WORDS` (5). All are frozen.
7. **`stopPhraseRule(body)`**: trim. Return false when empty. Split on whitespace and return false when there are more than 5 words, or when `wordCore(words[0])` is a non-STOP keyword. Compute `cores = words.map(wordCore)`. Return true when some phrase's words appear at consecutive indexes of `cores`, and either some core is a Messaging_Word or `cores.filter(nonEmpty)` equals the phrase's words. Split helpers: `hasPhraseAt`, `findPhrase`, `isPhraseOnly`.
8. **`fillerStopRule(body)`**: whitespace words `w0` and `w1` exist. `w0`, with trailing `.,!?:;` stripped and lowercased, is a Filler_Token, and `w1`, stripped the same way, is in `STOP_ALIAS_LIST`. No emoji removal, so this rule is stricter than the router and the one-way guarantee holds. When it is true, the router's `firstWord` sees the same two tokens and routes STOP.
9. **`stopKeywordCheck`**: `STOP_SET.has(keyword) || stopRules(normalizeMessage(body))`, where `stopRules = stopWordRule || fillerStopRule || stopPhraseRule`.
10. **Asset v3**: the shape changes to

    ```ts
    interface StopAliasAsset {
      readonly v: 3;
      readonly aliases: readonly string[];
      readonly trailingPunctuation: string;
      readonly stopMarker: string;
      readonly wordRule: { readonly aliases: readonly string[]; readonly maxWords: number; readonly otherKeywords: readonly string[] };
      readonly fillerRule: { readonly fillers: readonly string[] };
      readonly phraseRule: { readonly phrases: readonly string[]; readonly messagingWords: readonly string[] };
    }
    ```

    `phraseRule` reuses `wordRule.maxWords` and `wordRule.otherKeywords`. Both come from the same constants, so they cannot drift apart. `stopAliasAsset()` still returns a fresh object.
11. **Exports**: `index.ts` exports `FILLER_TOKENS`, `STOP_PHRASES`, `MESSAGING_WORDS`, `stopPhraseRule` and `fillerStopRule`. `router.exports.test.ts` and `gateway.exports.test.ts` are updated for the new names.

**File**: `packages/brain/src/reminder.parse.ts`

**Function**: `readExpression` plus a new `readDayOnly`

12. **`readDayOnly(tokens, i)`**: `day = DAY_WORDS.get(wordAt(tokens, i))`. Return null unless `day` is `tomorrow` or `dayAfter`. Set `at = skipFiller(tokens, i + 1)` and `next = wordAt(tokens, at)`. Return null if `isTimeLike(next)`, `PERIODS.has(next)` or `readRelative(tokens, at) !== null` (see item 15). Otherwise return `{ value: { kind: 'clock', day, period: null, hour: 9, minute: 0 }, next: i + 1 }`. The existing trailing `skipFiller` in `readExpression` then drops `ko`, `at` or `کو` (2.9).
13. **`readExpression`**: `readRelative(...) ?? readDayClock(...) ?? readDayOnly(...)`. Because it runs last, every input that parses today keeps its result (3.7). The `no-text` path is the existing one (2.10).
14. **Constant**: `DAY_ONLY_HOUR = 9`, with a comment linking 2.6.
15. **Decided edge**: "kal in 5 minutes x" stays `no-time`, as in the unfixed code. `readDayOnly` returns null when `readRelative(tokens, skipFiller(tokens, i + 1))` reads anything after the Day_Word and its optional Filler_Word, so a Day_Word followed by a relative time is never a Day_Only reminder. A unit test in `reminder.parse.unit.test.ts` pins `parseReminder('kal in 5 minutes x')` to `no-time`.

**File**: `apps/necromancer/android/app/src/main/java/dev/lazarus/necromancer/stop/StopAliasAsset.kt`

16. **`SUPPORTED_VERSION = 3`**. `parse` rejects any other `v` and requires `fillerRule.fillers` and `phraseRule.phrases`/`messagingWords` as non-empty string arrays. Each phrase must split into 2 or more words. A missing field returns null.
17. **`matches(body)`**: `keyword in aliases || matchesRules(normalized)`. NFKC and JS-whitespace trim run once, then `matchesWordRule || matchesFillerRule || matchesPhraseRule`, step for step like the TS functions. Each is a small function using `JsWhitespace.split`, `wordCore` and `trimEnd { it in trailingPunctuation }`. Kotlin keeps no keyword literal.

**File**: `StopKeywordCheck.kt`

18. The KDoc changes from `v == 2` to `v == 3`. There are no code changes.

**File**: `apps/necromancer/android/app/build.gradle`

19. Add `packages/brain/fixtures/stop-parity.json` to the `generateStopAliases` inputs, and pass `systemProperty "lazarus.stopParityPath", <absolute path>` to unit tests, next to `lazarus.stopAliasesPath`.

**File**: `packages/brain/fixtures/stop-parity.json` (new, committed)

20. A list of `{ "body": string, "stop": boolean }` cases. It holds all Probe_Messages, the examples from this design, the existing Kotlin pass/fail lists, and NFKC, emoji, ZWJ, NBSP, U+FEFF and Urdu-script variants. The brain and Kotlin tests both read it.

**Test updates caused by intended changes**

21. `reminder.parse.unit.test.ts`: remove `'kal x'` from the `no-time` list and add it to a new Day_Only block. `StopKeywordCheckTest.kt`: the version-replacement tests move to `"v":3`, and a `"v":2` asset is now rejected. `stopAliases.unit.test.ts`: the expected asset shape becomes v3. `router.arbitraries.ts`: `EXCLUDED_WORDS` gains the Filler_Tokens, the Stop_Phrase words and the Messaging_Words, so existing "plain word is QUESTION" properties do not meet the new rules by chance. `tools/mcp`: no code change. The MCP tools call the brain directly.

## Testing Strategy

### Validation Approach

First, run tests on the unfixed code to surface counterexamples and confirm the root causes. Then copy the unfixed functions into the Legacy snapshot, apply the fix, and check Properties 1 to 10. All brain tests use Vitest and fast-check with the existing PBT options (`GATEWAY_PBT_OPTIONS`, `REMINDER_PBT_OPTIONS`).

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that show the bug BEFORE implementing the fix. Confirm or refute the root cause analysis. If it is refuted, re-hypothesize.

**Test Plan**: Run the Property 1, 2 and 3 tests and the gap probe unit tests against the unfixed brain, and call the MCP `route_command` and `parse_reminder` tools at the Probe time. Record the "before" results for the journal.

**Test Cases**:

1. **Filler + REMIND**: "mujhe yaad dilana 8pm namaz" should be REMIND (will fail: QUESTION).
2. **Filler + HELP**: "mujhe madad chahiye" should be HELP (will fail: QUESTION).
3. **Filler + STOP alias**: "zara band karo" should be STOP and `stopKeywordCheck` true (will fail).
4. **Day_Only**: `parseReminder('karao parson doctor')` should be ok at 09:00 (will fail: `no-time`).
5. **Phrase + messaging word**: "mujhe msg mat bhejo" should be STOP (will fail: QUESTION).
6. **Phrase-only**: "mat bhejein" should be STOP (will fail).
7. **Overlap edge**: "mujhe yaad msg mat bhejo" should be STOP (will fail: QUESTION).

**Expected Counterexamples**:

- Any filler + alias body routes QUESTION, which confirms the first-word-only lookup.
- Any `kal`/`parson` + text argument gives `no-time`, which confirms the missing Day_Only branch.
- Any Stop_Phrase body is not STOP, and the asset has no phrase data, which confirms causes 3 and 4.

### Fix Checking

**Goal**: Verify that for all inputs where the bug condition holds, the fixed functions give the expected behavior.

**Pseudocode:**

```
FOR ALL input WHERE isBugCondition(input) DO
  routed := routeCommand_fixed(input.body)
  IF isC3(input.body) THEN
    ASSERT routed.command = STOP AND stopKeywordCheck_fixed(input.body)
  ELSE IF isC1(input.body) THEN
    ASSERT routed ≈ routeCommand_fixed(withoutFirstWord(input.body))   // command, argument, argumentMissing
    ASSERT routed.language = detectLanguage(input.body)
  END IF
  IF routed.command = REMIND AND isC2(routed.argument) THEN
    parsed := parseReminder_fixed(routed.argument)
    ASSERT parsed.expr = clock(day, 09:00) OR parsed.error = no-text
    ASSERT resolveDueTime(parsed.expr, input.receivedAt).dueAt
           = pkDayStart(input.receivedAt) + shift(day) × DAY_MS + 9h
  END IF
END FOR
```

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold, the fixed functions give the same result as the original ones.

**Pseudocode:**

```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT routeCommand_legacy(input.body) = routeCommand_fixed(input.body)
  ASSERT parseReminder_legacy(arg) = parseReminder_fixed(arg)    // arg = any non-C2 REMIND argument
END FOR
FOR ALL body DO
  ASSERT stopKeywordCheck_legacy(body) ⇒ stopKeywordCheck_fixed(body)
  ASSERT assetInterpreter(JSON(stopAliasAsset()), body) = stopKeywordCheck_fixed(body)
  ASSERT stopKeywordCheck_fixed(body) ⇒ routeCommand_fixed(body).command = STOP
END FOR
```

**Testing Approach**: Property-based testing is recommended for preservation checking because:

- It generates many test cases automatically across the input domain.
- It catches edge cases that manual unit tests might miss, such as emoji at word edges, NFKC forms and Urdu script.
- It gives strong guarantees that behavior is unchanged for all non-buggy inputs.

**Test Plan**: Before editing `router.ts`, `reminder.parse.ts` and `stopAliases.ts`, copy their unfixed functions verbatim into `packages/brain/src/legacy/` (`router.legacy.ts`, `reminder.parse.legacy.ts`, `stopAliases.legacy.ts`). Then write Properties 4 to 9 against them and confirm they pass on the unfixed code, where Legacy equals current. Then apply the fix.

**Test Cases**:

1. **Non-alias filler preservation**: filler + plain word, lone filler, and two fillers equal Legacy (Property 4).
2. **Alias-first preservation**: alias + Filler_Token, alias + alias, and "yaad mat bhejo" equal Legacy (Property 5).
3. **Long and non-phrase preservation**: more than 5 words, "bhejo mat", "matbhejo", "paise mat bhejo?" and "pin mat bhejo" equal Legacy (Properties 6, 7).
4. **Parser preservation**: `aaj doctor`, `kal 25 doctor`, `kal shaam 25 x`, `doctor` and every existing generator equal Legacy, and the round trip holds (Property 9).

### Unit Tests

- **Probe_Messages** at the Probe time (`router.unit.test.ts` plus a new `roman-urdu-gaps.unit.test.ts` that chains `routeCommand`, `parseReminder`, `resolveDueTime` and `formatWhen`):
  - "yaad dilao kal subah 9 dawai": REMIND, 2026-11-29 09:00.
  - "yaad 10 minute baad chai": REMIND, 2026-11-28 15:10.
  - "yaad dilao shaam 6 baje dukaan": REMIND, 2026-11-28 18:00.
  - "band karo": STOP.
  - "dukaan kab band hoti hai": QUESTION.
  - "dhoka aap ka inaam nikla hai pin bhejein": SCAM.
  - "madad chahiye": HELP.
  - "mujhe yaad dilana 8pm namaz": REMIND, 2026-11-28 20:00, text "namaz".
  - "yaad karao parson doctor": REMIND, 2026-11-30 09:00, text "doctor".
  - "mujhe msg mat bhejo": STOP.
- **Extra required cases**: "mujhe madad chahiye" is HELP in Roman Urdu. "dukaan kab band hoti hai" is QUESTION. "paise mat bhejo?" and "pin mat bhejo" are QUESTION and `stopKeywordCheck` false.
- **Filler forms**: "Please, yaad 8pm namaz", "PLZ help", "zara band karo", "please band karo" (STOP, check true). "mujhe", "please!", "zara" and "please mujhe yaad 8pm namaz" stay QUESTION. "mujhe list" is LIST. "mujhe list karo" is QUESTION with argument "list karo".
- **STOP phrase forms**: "sms mat bhejiye", "mat bhejo", "Mat bhejein!" and "مت بھیجو 🙏" are STOP. "please mat bhejo", "mujhe mat bhejo" and "bhai mujhe kal tak paise mat bhejo please" are QUESTION. "mujhe yaad mat bhejo" is REMIND with argument "mat bhejo". "mujhe yaad msg mat bhejo" is STOP. "yaad mat bhejo" is REMIND.
- **Day_Only**: "kal x", "kal ko doctor", "KAL doctor", "پرسوں ڈاکٹر" and "mujhe kal doctor" are ok at 09:00. "kal" and "kal ko" are `no-text`. "aaj doctor", "today x", "kal 25 doctor" and "kal shaam 25 x" are `no-time`. Receive times 00:30, 08:59, 21:00 and 23:59 PKT resolve to the next and second-next calendar day at 09:00.
- **Pipeline**: "yaad karao parson doctor" gives "Reminder 1 set for 30 Nov 9:00 Pakistan time. LIST shows all, CANCEL 1 removes it." Filler or phrase STOP bodies give the STOP handling with no AI call and no stored body.
- **Asset**: `stopAliasAsset()` deep-equals the v3 shape. `stop-parity.json` cases match `stopKeywordCheck`.
- **Kotlin** (`StopKeywordCheckTest.kt`): every `stop-parity.json` case gives `matches(body) == stop`. `"v":2` and `"v":4` assets are rejected and logged once. Assets missing `phraseRule` or `fillerRule` are rejected. The missing-asset test is unchanged.

### Property-Based Tests

New files under `packages/brain/src/`, each headed `// Feature: roman-urdu-gaps, Property N: ...`:

- `router.filler.property.test.ts`: Property 1 (random filler casing and punctuation, any alias, random tails) and Property 4.
- `router.preserve.property.test.ts`: Property 5, using Legacy `routeCommand` on `anyText`, alias-led and `band`-mid bodies.
- `stopPhrase.property.test.ts`: Property 3 (generated 1 to 5 word bodies with phrase, messaging word, edge punctuation and emoji), Property 6 (6 to 12 words) and Property 7.
- `stopAliases.parity.property.test.ts`: Property 8. A TS `assetInterpreter` reads only the JSON-parsed asset and mirrors `StopAliasAsset.kt`. It is compared with `stopKeywordCheck`, with the Legacy-implies-new superset check, and with the soundness check from the existing Property 36, whose generators gain filler and phrase bodies.
- `reminder.parse.dayonly.property.test.ts`: Property 2 over `fc.integer` receive times across the full year range used by the existing resolver tests.
- `reminder.parse.preserve.property.test.ts`: Property 9, Legacy equality over the existing reminder arbitraries plus `aaj`/invalid-time/period-led arguments. The existing `reminder.print.roundtrip.property.test.ts` stays as it is.
- Property 10 is covered by re-running the existing `singlepart.property.test.ts`, `maxparts.property.test.ts`, `reminder.texts.*` and `gateway.texts.unit.test.ts`, plus one added case for Reminder_Set_Text with a Day_Only due time in every language.

### Integration Tests

- **MCP re-run**: call `route_command` and `parse_reminder` on all 10 Probe_Messages with `receivedAt` `2026-11-28T15:00:00+05:00`, before and after, and record both tables in docs/kiro-journal.md. `tools/mcp` `npm test` must pass.
- **Gateway pipeline**: `gateway.pipeline.stopwins.property.test.ts` and `reminder.delivery.stopwins.property.test.ts` must pass with the new STOP forms. After "mujhe msg mat bhejo", nothing (reminders included) goes to that number until START, then the Welcome_Back_Text.
- **Asset export to Kotlin**: `npm test` (brain, including `stopAliases.script.test.ts`), `npx jest` in apps/necromancer (`docs.test.ts` export check) and `./gradlew testDebugUnitTest` (real generated v3 asset plus `stop-parity.json`) all pass. Brain `typecheck` and `lint` stay clean.
