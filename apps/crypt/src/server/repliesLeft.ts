import 'server-only';
import { SESSION_AI_LIMIT } from '../protocol/limits';
// Replies_Left (judge fix, Requirement 1.7): Gemini replies this
// Simulator_Session may still get. It depends only on the Snapshot's
// `aiReplies`, never on the brain's rate window or Daily_Send_Cap.
export function repliesLeft(aiReplies: number): number {
  return SESSION_AI_LIMIT - aiReplies;
}
