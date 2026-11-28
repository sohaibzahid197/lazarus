# Requirements Document

## Introduction

Judge fixes for Lazarus. Brain changes (SCAM verdict, reminder parsing, STOP word rule, HELP texts, MAX_PARTS=3) are already done in the working tree. This spec covers the remaining work: the Crypt simulator session limit and client polish, flaky tests, the committed debug keystore, Necromancer fallout, three-times verification, the journal entry, and the commit.

## Glossary

- **Crypt_Server**: The Ouija request handler in `apps/crypt/src/server`.
- **Crypt_Client**: The Ouija simulator UI in `apps/crypt/src` (session reducer, PhoneMock, ExampleList).
- **Snapshot**: The session state sent between Crypt_Client and Crypt_Server, parsed by `snapshot.parse.ts` and printed by `snapshot.print.ts`.
- **AI_Reply_Count**: The `aiReplies` integer in the Snapshot, in the range 0..SESSION_AI_LIMIT.
- **SESSION_AI_LIMIT**: The constant 10 in `apps/crypt/src/protocol/limits.ts`.
- **AI_Command**: A routed command of kind QUESTION, or SCAM with a non-empty argument.
- **Try_Later_Text**: `FIXED_TEXTS[lang].tryLater` from the brain.
- **Spirit_Rest_Text**: `SPIRIT_REST_TEXT[lang]` in `apps/crypt/src/server/spiritTexts.ts`.
- **Source_Guard**: `apps/crypt/src/test/sourceGuards.unit.test.ts`.
- **Test_Suites**: brain Vitest/tsc/eslint, Crypt lint/typecheck/Vitest/e2e, Necromancer Jest, Kotlin JVM tests, and root lint/typecheck.
- **Repo**: The Lazarus git repository.

## Requirements

### Requirement 1: Session AI limit

**User Story:** As a hackathon judge, I want a clear limit of 10 AI replies per simulator session, so that free Gemini quota is protected and commands stay free.

#### Acceptance Criteria

1. IF the Snapshot AI_Reply_Count is missing or is not an integer from 0 to SESSION_AI_LIMIT, THEN THE Crypt_Server SHALL reject the Snapshot with the error code `bad-count`.
2. THE Crypt_Server SHALL print AI_Reply_Count in every returned Snapshot such that parsing the printed Snapshot returns the same AI_Reply_Count.
3. WHEN AI_Reply_Count equals SESSION_AI_LIMIT and the sender is not opted out and the message routes to an AI_Command, THE Crypt_Server SHALL return 0 reply parts, `sessionLimit: true`, and the unchanged Snapshot without calling the AI client.
4. WHEN an AI_Command produces the outcome `replied`, THE Crypt_Server SHALL increase AI_Reply_Count by 1, including forced LIKELY SCAM replies.
5. WHEN a message routes to a command other than an AI_Command, THE Crypt_Server SHALL keep AI_Reply_Count unchanged.
6. WHEN a delivery request is handled, THE Crypt_Server SHALL keep AI_Reply_Count unchanged.
7. THE Crypt_Server SHALL set `repliesLeft` to SESSION_AI_LIMIT minus AI_Reply_Count in every message response.
8. THE Crypt_Server SHALL use SIMULATOR_SETTINGS for the brain gateway settings of every simulator session.

### Requirement 2: Spirit reply on AI failure

**User Story:** As a hackathon judge, I want an in-character reply when Gemini fails, so that the simulator stays in theme.

#### Acceptance Criteria

1. WHEN a reply part equals Try_Later_Text for the reply language, THE Crypt_Server SHALL replace that part with Spirit_Rest_Text for the same language.

### Requirement 3: Simulator client polish

**User Story:** As a hackathon judge, I want clear session notes and one-tap examples, so that I can test quickly on desktop and mobile.

#### Acceptance Criteria

1. WHEN a session starts or is reset, THE Crypt_Client SHALL show `repliesLeft` equal to SESSION_AI_LIMIT.
2. WHEN a response has `sessionLimit: true`, THE Crypt_Client SHALL add a session limit system note and highlight the New session button using theme tokens.
3. WHEN a response has the STOP outcome, THE Crypt_Client SHALL add a grey system note with the exact text "Opted out. Text START to resume."
4. WHEN an example button is pressed and sending is enabled, THE Crypt_Client SHALL send the example text immediately.
5. WHILE the viewport is narrower than 768px, THE Crypt_Client SHALL show the examples as a horizontally scrollable row above the input.
6. THE Crypt_Client SHALL contain no user-visible text mentioning TRANSLATE, "coming soon" or "jald".
7. THE Source_Guard SHALL keep forbidding numeric literals for `perNumberLimit`, `rateWindowMinutes` and `dailySendCap`, and SHALL pass against the Crypt sources.

### Requirement 4: Flaky tests

**User Story:** As a developer, I want deterministic test runs, so that every suite passes on every run.

#### Acceptance Criteria

1. THE Test_Suites SHALL give `session.sanity.test.ts`, `settingsScreen.publish.test.tsx` and brain answer.cache Property 15 explicit timeouts or fewer runs while keeping every assertion unchanged.

### Requirement 5: Debug keystore

**User Story:** As a maintainer, I want the debug keystore out of git, so that no signing key is committed.

#### Acceptance Criteria

1. THE Repo SHALL stop tracking `apps/necromancer/android/app/debug.keystore` and SHALL list the file in `.gitignore`.

### Requirement 6: Necromancer fallout

**User Story:** As a developer, I want the Android app suites to match the new brain texts and limits, so that the gateway stays correct.

#### Acceptance Criteria

1. WHEN the Necromancer Jest suite and the Kotlin JVM suite run, THE Test_Suites SHALL pass with the new HELP texts, MAX_PARTS of 3, and stop alias asset v2.

### Requirement 7: Verification, journal and commit

**User Story:** As a maintainer, I want verified, documented and pushed fixes, so that judges see a stable build.

#### Acceptance Criteria

1. WHEN the work is complete, THE Test_Suites SHALL pass on 3 consecutive runs each.
2. THE Repo SHALL contain a dated "polish: judge fixes" section in `docs/kiro-journal.md` listing the 7 fixes and the recorded decisions.
3. IF the staged diff contains a string starting with `AIza` or build output, THEN THE Repo SHALL not be committed until those entries are unstaged.
4. WHEN verification passes, THE Repo SHALL record one commit "polish: judge fixes" from the listed paths only and push it to `origin main` without force.
