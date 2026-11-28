import { describe, expect, it } from 'vitest';
import { SPIRIT_REST_EN } from '../../e2e/spirit';
import { SPIRIT_REST_TEXT } from './spiritTexts';

describe('Spirit_Rest_Text copy for the e2e specs', () => {
  it('matches the English Spirit_Rest_Text the server sends', () => {
    expect(SPIRIT_REST_EN).toBe(SPIRIT_REST_TEXT.en);
  });
});
