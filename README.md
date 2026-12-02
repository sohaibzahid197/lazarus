<img src="docs/media/lazarus-icon.png" alt="Lazarus icon: an old button phone with a halo and an SMS bubble" width="120" align="right">

# Lazarus

**Raise the dead. Reach the unreached.**

Lazarus turns an old Android phone from a drawer into a free AI helper that anyone can reach by plain SMS, in English, Roman Urdu or Urdu. The person texting needs no internet, no smartphone and no app: a basic button phone is enough.

Built for **Kiroween 2026, Resurrection category**, with [Kiro](https://kiro.dev).

![The Ouija simulator answering an Urdu weather question in three SMS parts, then flagging a PIN prize text as LIKELY SCAM](docs/media/ouija-simulator.png)

## Try it in 30 seconds

Live demo: **https://lazarus-xi.vercel.app**

The Ouija simulator is a phone in your browser. It runs the same brain as the real gateway and shows every reply as real SMS parts (GSM-7 or UCS-2, part counts included). Tap these examples in order:

1. **HELP**: the command list, in one SMS.
2. **SCAM You won a prize, send your PIN to claim it**: one clear verdict, `LIKELY SCAM`.
3. **REMIND in 1 minute drink water**: the reminder arrives one minute later.
4. **آج موسم کیسا ہے؟** (Urdu question): the answer comes back in Urdu script, split into SMS parts.
5. **STOP**, then **START**: opt out and back in.

The simulator allows 10 AI replies per session. Commands are free. **New session** resets it.

## Why

Millions of people in Pakistan still use button phones or have no reliable mobile data, but almost everyone can send an SMS. Meanwhile, old Android phones sit unused in drawers. Lazarus brings one back to life as a gateway: it receives an SMS, asks Gemini (free tier) for a short, safe answer, and texts the reply back.

## Commands

Every command works in English, Roman Urdu and Urdu script. Anything that is not a command is treated as a question for the AI.

| Command | Roman Urdu | Urdu | Syntax | What it does |
|---|---|---|---|---|
| HELP | madad | مدد | `HELP` | Lists the commands. |
| *(question)* | | | any text | Answers in the language you wrote in, in 1 to 3 SMS parts. |
| SCAM | dhoka | دھوکہ | `SCAM <message>` | Checks a suspicious message: LIKELY SCAM, UNSURE or LOOKS SAFE, with a reason. PIN/OTP requests, prizes and urgent payments are always LIKELY SCAM. |
| REMIND | yaad | یاد | `REMIND 8pm <text>`, `REMIND in 10 minutes <text>`, `yaad dilao kal 9 baje dawai` | Sets a reminder in Pakistan time (today, kal, parson). A day with no hour means 9:00 AM. |
| LIST | fehrist | فہرست | `LIST` | Shows your active reminders. |
| CANCEL | mansookh | منسوخ | `CANCEL 1` | Removes one reminder. |
| STOP | band | بند | `STOP`, `sms mat bhejiye` | Ends all texts to your number, reminders included. Short messages like "please stop sending me messages" or "msg mat bhejo" also count. |
| START | shuru | شروع | `START` | Turns texts back on. |

## How it works

```mermaid
flowchart LR
  A[Button phone] -- SMS --> B[Necromancer<br/>old Android phone<br/>React Native + Kotlin]
  B --> C[brain package<br/>route, check, split]
  C -- question / SCAM --> D[Gemini free tier]
  D --> C
  C -- 1 to 3 SMS parts --> B
  B -- SMS --> A
  C -. same code .-> E[The Crypt web app<br/>Ouija simulator on Vercel]
```

- **`packages/brain`** (TypeScript): all the logic. Command routing in three languages, SMS splitting with correct GSM-7/UCS-2 part counting, the AI answer service (short answers, redaction of numbers and keys, scam rules), reminders in Pakistan time, rate limits and STOP handling. It has no Android or web code, so both apps share it.
- **`apps/necromancer`**: the Android gateway. React Native runs the brain; Kotlin handles SMS receive and send, a foreground service, an encrypted key store, reminder alarms and a native STOP fallback that works even if JavaScript cannot start.
- **`apps/crypt`**: a Next.js app with the Ouija simulator (a T9 keypad phone) and The Crypt dashboard. The server holds no session state and never shows the API key or a phone number.

Safety defaults on the gateway: 5 replies per number per hour, at most 200 SMS a day, STOP always wins, and replies never exceed 3 parts.

## Run it

Requirements: Node.js 22.11 or later. A free Gemini API key from Google AI Studio is optional for the web app (without one, questions get a polite "try later" reply).

```sh
git clone https://github.com/sohaibzahid197/lazarus.git
cd lazarus
npm install
cp .env.example .env      # put your GEMINI_API_KEY in .env (never commit it)
```

**Tests** (run each line from the repo root)

```sh
npm test                  # brain + crypt (Vitest)
cd apps/crypt && npm run build && npx playwright test     # browser tests
cd apps/necromancer && npx jest                           # gateway JS
cd apps/necromancer/android && ./gradlew testDebugUnitTest # Kotlin
cd tools/mcp && npm install && npm test                  # MCP server
```

**Web app (simulator)**

```sh
cd apps/crypt
set -a && source ../../.env && set +a
npm run dev               # http://localhost:3000
```

**Android gateway (sideloaded, not on the Play Store)**

```sh
cd apps/necromancer && npm install
cd android && ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

On the phone, the app walks you through setup: allow restricted settings, grant SMS and notification permissions, paste the Gemini key (stored encrypted on the phone), then on Xiaomi HyperOS turn on **Autostart**, set battery to **No restrictions** and lock the app in recent apps. Full steps: [apps/necromancer/README.md](apps/necromancer/README.md).

## How we used Kiro

Lazarus was built spec-first in Kiro. Everything is in [`.kiro/`](.kiro):

- **8 specs**, each with requirements, design (with correctness properties) and tasks:
  [sms-message-splitter](.kiro/specs/sms-message-splitter),
  [brain-command-router](.kiro/specs/brain-command-router),
  [ai-answer-service](.kiro/specs/ai-answer-service),
  [necromancer-sms-gateway](.kiro/specs/necromancer-sms-gateway),
  [sms-reminders](.kiro/specs/sms-reminders),
  [crypt-ouija-simulator](.kiro/specs/crypt-ouija-simulator),
  [judge-fixes](.kiro/specs/judge-fixes),
  [roman-urdu-gaps](.kiro/specs/roman-urdu-gaps).
- **4 steering files** ([product](.kiro/steering/product.md), [tech](.kiro/steering/tech.md), [design](.kiro/steering/design.md), [sms-rules](.kiro/steering/sms-rules.md)) so every spec followed the same SMS rules and tone.
- **4 hooks**: run brain tests on save, warn on API keys or phone numbers in any saved file, keep HELP texts and this commands table in sync, and write a journal entry when a spec completes.
- **2 custom agents**: [android-native](.kiro/agents/android-native.md) (Kotlin, SMS APIs, HyperOS quirks) and [ghost-ux](.kiro/agents/ghost-ux.md) (accessibility and design review).
- **MCP server** ([tools/mcp](tools/mcp/server.ts), registered in [.kiro/settings/mcp.json](.kiro/settings/mcp.json)): exposes the real brain as tools (`route_command`, `split_sms`, `parse_reminder`, `scam_signal`), so Kiro can try SMS inputs while writing specs, with no AI calls and no keys. Its first probe of 10 Roman Urdu messages found 3 gaps; spec 8 (roman-urdu-gaps) fixed them, and the same probe now passes 10 of 10.
- **Vibe coding vs specs.** The first React Native Android shell was vibe-coded to get a running app fast. Everything with rules that must not break (SMS part counting, STOP, reminders, scam verdicts, privacy) was spec-driven, because each requirement became a property test. Specs 4 to 6 ran in Kiro's orchestrator mode with parallel sub-agents.
- **What the property tests caught**, recorded in [docs/kiro-journal.md](docs/kiro-journal.md): 140 emoji in a reminder would need 4 SMS parts (the limit changed to 140 UTF-16 units); Android ends a whole database upgrade on any statement starting with "ROL", which broke a savepoint; and axe found keypad labels missing from the keys' accessible names.

## Tests

Every suite passes three runs in a row:

| Suite | Tests |
|---|---|
| brain (Vitest + fast-check) | 1,657 |
| crypt (Vitest) | 369 |
| crypt (Playwright, incl. axe accessibility) | 20 |
| Necromancer (Jest) | 344 |
| Necromancer (Kotlin JVM) | 117 |
| MCP server (end-to-end over stdio) | 2 |

## License

[MIT](LICENSE)
