import { describe, expect, it } from 'vitest';
import { MAX_BODY_UNITS, SESSION_AI_LIMIT } from '../protocol/limits';
import { LENGTH_LIMIT_TEXT, repliesLeftText, STATE_LABELS } from './texts';

describe('UI texts', () => {
  it('formats the Replies_Left_Indicator against SESSION_AI_LIMIT', () => {
    expect(SESSION_AI_LIMIT).toBe(10);
    expect(repliesLeftText(SESSION_AI_LIMIT, SESSION_AI_LIMIT)).toBe('Replies left: 10 of 10');
    expect(repliesLeftText(0, SESSION_AI_LIMIT)).toBe('Replies left: 0 of 10');
  });

  it('names the same length limit as MAX_BODY_UNITS', () => {
    expect(LENGTH_LIMIT_TEXT).toContain(String(MAX_BODY_UNITS));
  });

  it('has the state labels of Requirement 14', () => {
    expect(STATE_LABELS).toEqual({
      ALIVE: 'Alive',
      SENDING: 'Sending…',
      SLEEPING: 'Sleeping: STOP is on',
      ERROR: 'Error',
    });
  });
});
