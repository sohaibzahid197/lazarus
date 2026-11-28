// Replies_Left_Indicator and its 0-hint (Requirements 19.7, 19.9; judge fixes 3.1).
// The total is SESSION_AI_LIMIT, the Gemini replies one Simulator_Session may
// get. Announcements go through Announcer (19.11), so this component has no
// live region.
import { SESSION_AI_LIMIT } from '../protocol/limits';
import { NO_REPLIES_LEFT_HINT, repliesLeftText } from './texts';

export interface RepliesLeftProps {
  /** Latest Replies_Left of the session, 0 to SESSION_AI_LIMIT. */
  readonly repliesLeft: number;
}

export function RepliesLeft({ repliesLeft }: RepliesLeftProps) {
  return (
    <div className="replies-left">
      <p className="replies-left__count">
        {repliesLeftText(repliesLeft, SESSION_AI_LIMIT)}
      </p>
      {repliesLeft === 0 ? <p className="replies-left__hint">{NO_REPLIES_LEFT_HINT}</p> : null}
    </div>
  );
}
