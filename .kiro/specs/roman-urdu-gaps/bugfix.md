# Bugfix Requirements Document

## Introduction

The lazarus-brain MCP probe (docs/kiro-journal.md, "MCP: lazarus-brain server", received 2026-11-28 15:00 PKT) sent 10 Roman Urdu messages through the real brain. 7 worked and 3 failed:

- **Gap 1, leading filler.** "mujhe yaad dilana 8pm namaz" is routed as QUESTION, because the router decides on the first word only and "mujhe" is not a command word. "mujhe madad chahiye" is also a QUESTION instead of HELP. The message goes to Gemini instead of the command the person asked for.
- **Gap 2, day word with no hour.** "yaad karao parson doctor" fails with `no-time`, so the person gets the time help text and no reminder is set.
- **Gap 3, "do not send" opt-outs.** "mujhe msg mat bhejo" is not STOP, so a person who asked to stop keeps getting messages. This breaks the spirit of the product rule "STOP always wins".

Bug conditions:

- **C1(X)**: after normalization, the first word of X (emoji and trailing punctuation removed, lowercased) is a Filler_Token, and the second word is a command alias.
- **C2(X)**: X is a REMIND message whose argument starts (after the existing lead words) with a tomorrow or day-after Day_Word, and no clock time, bare hour, `baje` hour or Day_Period follows it.
- **C3(X)**: X has 1 to 5 words, does not start with a non-STOP command keyword, contains a Stop_Phrase as consecutive whole words, and either also contains a Messaging_Word as a whole word or consists of only the Stop_Phrase.

Terms used below:

- **Filler_Token**: one of `mujhe`, `mujhay`, `please`, `plz`, `zara`, matched case-insensitively after the router's usual emoji and trailing punctuation removal.
- **Command alias**: a key of the router's alias table (English, Roman Urdu or Urdu script). All aliases are single words today, so there are no multi-word aliases to handle.
- **Day_Only reminder**: a REMIND message under C2.
- **Stop_Phrase**: `mat bhejo`, `mat bhejna`, `mat bhejein`, `mat bhejiye`, or Urdu script `مت بھیجو`.
- **Messaging_Word**: `msg`, `msgs`, `sms`, `message`, `messages`, `text`, `texts`, `میسج`, `پیغام`, matched as a whole word on its core (punctuation, symbols and emoji cut from both ends, lowercased).
- **Stop_Phrase-only message**: a message whose words, after core normalization, are exactly one Stop_Phrase and nothing else (for example "mat bhejo", "Mat bhejein!", "مت بھیجو 🙏").
- **Stop_Asset**: the build-time `stop_aliases.json` exported by the brain and read by the Kotlin paused-path fallback in apps/necromancer.
- **Probe_Messages**: the 10 messages listed in the journal entry.

Completion criteria (to become the final tasks):

- Re-run the 10 Probe_Messages with the lazarus-brain MCP tools `route_command` and `parse_reminder` at 2026-11-28T15:00:00+05:00 and show before and after results. The 7 that worked must give the same result; the 3 gaps must now be REMIND (20:00), REMIND (day after tomorrow 09:00) and STOP.
- Pass `npm test` at the repo root (brain and crypt), `npx jest` in apps/necromancer, `./gradlew testDebugUnitTest` in apps/necromancer/android, and `npm test` in tools/mcp. Brain typecheck and lint stay clean.
- Append a dated entry to docs/kiro-journal.md.
- Commit as "spec 8: roman-urdu-gaps". Do not push.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a message starts with a Filler_Token followed by a command alias (for example "mujhe yaad dilana 8pm namaz") THEN the system routes it as QUESTION and sends it to the AI instead of running the command

1.2 WHEN the message is "mujhe madad chahiye" THEN the system routes it as QUESTION instead of HELP

1.3 WHEN a message starts with a Filler_Token followed by a STOP alias that is only a first-word alias (for example "zara band karo" or "please band karo") THEN the system routes it as QUESTION, and the Kotlin fallback does not treat it as STOP either

1.4 WHEN a REMIND message has a tomorrow or day-after Day_Word (`kal`, `کل`, `tomorrow`, `parson`, `parso`, `parsoon`, `parsun`, `پرسوں`) and no hour (for example "yaad karao parson doctor") THEN the system returns `no-time` and replies with the time help text instead of setting a reminder

1.5 WHEN a message of 5 words or fewer contains a Stop_Phrase and either a Messaging_Word (for example "mujhe msg mat bhejo") or nothing but the Stop_Phrase (for example "mat bhejein") THEN the system routes it as QUESTION or another command instead of STOP

1.6 WHEN a short message containing a Stop_Phrase arrives while the gateway is paused and the Kotlin fallback check runs THEN the fallback does not record it as an opt-out, because the Stop_Asset (v2) has no Stop_Phrases

### Expected Behavior (Correct)

2.1 WHEN the first word of a normalized message is a Filler_Token and the second word is a command alias THEN the system SHALL route the message exactly as it would route the same message with the first word removed (same command, same argument, same LIST and CANCEL strict-form checks), for every command, so "mujhe yaad dilana 8pm namaz" is REMIND with argument "dilana 8pm namaz"

2.2 WHEN the message is "mujhe madad chahiye" THEN the system SHALL route it as HELP

2.3 WHEN the first word is a Filler_Token THEN the system SHALL match it with the same rules as a command keyword: case-insensitive, emoji removed, trailing `.,!?:;` removed (so "Please, yaad 8pm namaz" and "PLZ help" use the second word)

2.4 WHEN a Filler_Token is followed by a STOP alias (`stop`, `band`, `بند`) THEN the system SHALL route the message as STOP, and the Stop_Asset v3 SHALL carry the Filler_Tokens so the Kotlin fallback also returns true for the same body

2.5 WHEN the language of a filler message is detected THEN the system SHALL detect it on the whole message, as today, so "mujhe madad chahiye" replies in Roman Urdu

2.6 WHEN a REMIND message is a Day_Only reminder THEN the system SHALL parse it with the time 09:00 on that day and the rest of the words as the Reminder_Text, so "yaad karao parson doctor" received 2026-11-28 15:00 PKT is due 2026-11-30 09:00 PKT with text "doctor"

2.7 WHEN a Day_Only reminder uses a tomorrow Day_Word THEN the system SHALL resolve it to 09:00 Pakistan_Time on the next Pakistan_Time calendar day, and with a day-after Day_Word to 09:00 two calendar days later, for any receive time including 00:00 to 08:59 and 21:00 to 23:59, so the result is never `past` and never `too-far`

2.8 WHEN a Day_Only reminder is set THEN the system SHALL send the usual Reminder_Set_Text, whose time comes from `formatWhen`, so the person sees the date and `9:00` (for example "Reminder 1 set for 30 Nov 9:00 Pakistan time. ...")

2.9 WHEN a tomorrow or day-after Day_Word is followed by an optional Filler_Word (`ko`, `at`, `کو`) and then text with no time (for example "yaad kal ko doctor") THEN the system SHALL treat it as a Day_Only reminder with the Filler_Word not part of the Reminder_Text

2.10 WHEN a Day_Only reminder has no words after the Day_Word (for example "yaad kal") THEN the system SHALL return `no-text` and reply with the REMIND usage hint

2.11 WHEN a message of 1 to 5 words (whitespace split of the normalized body) contains a Stop_Phrase as consecutive whole words, matched on each word's core (punctuation, symbols and emoji cut from both ends, lowercased), its first word is not a non-STOP command keyword, and either (a) it also contains a Messaging_Word as a whole word on the same core normalization or (b) it is a Stop_Phrase-only message THEN the system SHALL route it as STOP, so "mujhe msg mat bhejo", "sms mat bhejiye" and "mat bhejo" are STOP

2.12 WHEN the Stop_Asset is exported THEN it SHALL be version 3 and SHALL carry the Stop_Phrases, the Messaging_Words and the Filler_Tokens next to the existing fields, and the Kotlin fallback SHALL accept only v3 and SHALL return true for a body exactly when the brain's reference model `stopKeywordCheck` returns true for it

2.13 WHEN the Kotlin fallback returns true for a body THEN the brain router SHALL also route that body as STOP (the existing one-way guarantee, extended to Stop_Phrases and filler + STOP alias)

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a message starts with a Filler_Token and the second word is not a command alias (for example "mujhe bukhar hai kya karun" or "please tell me the weather") THEN the system SHALL CONTINUE TO route it as QUESTION with the whole message as the argument

3.2 WHEN a message is only a Filler_Token (for example "mujhe", "please!" or "zara") THEN the system SHALL CONTINUE TO route it as QUESTION with the same argument as today

3.3 WHEN a message starts with two Filler_Tokens (for example "please mujhe yaad 8pm namaz") THEN the system SHALL CONTINUE TO route it as today, because only one leading Filler_Token is skipped

3.4 WHEN a message's first word is a command alias THEN the system SHALL CONTINUE TO route it by that first word with the same result as today, including when the second word is a Filler_Token or a command alias

3.5 WHEN a message has no leading Filler_Token THEN the system SHALL CONTINUE TO route it exactly as today, except where C3 makes it STOP

3.6 WHEN a REMIND message has `aaj`, `آج` or `today` and no hour (for example "yaad aaj doctor") THEN the system SHALL CONTINUE TO return `no-time`

3.7 WHEN a REMIND message has a Day_Word followed by a clock time, a bare hour with a Day_Period, an `H baje` hour or a Day_Period alone (for example "yaad dilao kal subah 9 dawai", "yaad kal 9 baje dawai", "yaad kal shaam doctor") THEN the system SHALL CONTINUE TO parse and resolve it exactly as today

3.8 WHEN a tomorrow or day-after Day_Word is followed by a time-like token that is not a valid time (for example "yaad kal 25 doctor") THEN the system SHALL CONTINUE TO return `no-time` instead of defaulting to 09:00

3.9 WHEN a REMIND message has no Day_Word and no time (for example "yaad karao doctor") THEN the system SHALL CONTINUE TO return `no-time`

3.10 WHEN any valid Time_Expression is printed by the Time_Printer and parsed again THEN the system SHALL CONTINUE TO return the same Time_Expression, and every value the Time_Parser returns, Day_Only ones included, SHALL CONTINUE TO pass `isValidTimeExpression`

3.11 WHEN a message has more than 5 words THEN the system SHALL CONTINUE TO never route it as STOP because of a Stop_Phrase (for example "bhai mujhe kal tak paise mat bhejo please")

3.12 WHEN a message contains "mat" and "bhejo" not as consecutive whole words, or contains a verb form that is not a Stop_Phrase (for example "bhejo mat", "matbhejo") THEN the system SHALL CONTINUE TO route it as today

3.13 WHEN a message starts with a non-STOP command keyword (for example "yaad mat bhejo") THEN the system SHALL CONTINUE TO route it by that keyword, as the existing STOP word rule does

3.14 WHEN a question uses `band` or `بند` after the first word (for example "dukaan kab band hoti hai") THEN the system SHALL CONTINUE TO route it as QUESTION

3.15 WHEN a number has sent STOP THEN the system SHALL CONTINUE TO send nothing to it, reminders included, until it sends START, and START SHALL CONTINUE TO resume replies with the Welcome_Back_Text

3.16 WHEN a message routed as STOP through a Filler_Token or a Stop_Phrase is handled THEN the system SHALL CONTINUE TO apply the same STOP handling as any other STOP (opt-out recorded, no AI call, body never stored)

3.17 WHEN the Stop_Asset or the Kotlin fallback is missing, unreadable or the wrong version THEN the Kotlin fallback SHALL CONTINUE TO return false and log one line, so a broken build never creates a false opt-out

3.18 WHEN HELP, usage, Reminder_Set_Text or other fixed texts are sent in any language THEN the system SHALL CONTINUE TO keep each within its existing SMS part limit (1 part for Help_Text and usage hints, 1 or 2 for Time_Help_Text) and within the 3-part hard cap

3.19 WHEN the 7 Probe_Messages that already worked are re-run at 2026-11-28 15:00 PKT THEN the system SHALL CONTINUE TO give the same results: tomorrow 09:00, 15:10, 18:00, STOP, QUESTION, SCAM and HELP

3.20 WHEN a short message contains a Stop_Phrase but no Messaging_Word and is not a Stop_Phrase-only message (for example "paise mat bhejo?" or "pin mat bhejo") THEN the system SHALL CONTINUE TO route it as QUESTION, and these two examples SHALL be covered by unit tests

3.21 WHEN a message is a Filler_Token followed only by a Stop_Phrase, with no Messaging_Word (for example "please mat bhejo" or "mujhe mat bhejo") THEN the system SHALL CONTINUE TO route it as QUESTION, because it is not a Stop_Phrase-only message and the word after the Filler_Token is not a command alias

3.22 WHEN the message is "mujhe yaad mat bhejo" THEN the system SHALL NOT route it as STOP, because it has no Messaging_Word and is not a Stop_Phrase-only message; it SHALL be routed by the filler rule (2.1) exactly as "yaad mat bhejo" is routed (3.13)
