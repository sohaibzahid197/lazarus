// The English Spirit_Rest_Text (judge fixes 2.1) for the e2e specs.
// src/server/spiritTexts.ts starts with `import 'server-only'`, which a
// Playwright (Node) test cannot load, so the text is repeated here.
// src/server/spiritTexts.unit.test.ts checks that both stay equal.
export const SPIRIT_REST_EN = 'The spirits are resting right now. Please ask again in a little while.';
