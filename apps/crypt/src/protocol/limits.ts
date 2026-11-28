// Size limits shared by the client and the Simulator_Route.

/** Longest Message_Body in UTF-16 code units (Glossary: Message_Body). */
export const MAX_BODY_UNITS = 480;

/** Largest raw Simulator_Request body in bytes (Requirement 7.8). */
export const MAX_REQUEST_BYTES = 16_384;

/**
 * Gemini replies (answered QUESTIONs and SCAM checks that needed the model)
 * one Simulator_Session may get before New session (judge fix). Commands
 * such as HELP, STOP and REMIND are free.
 */
export const SESSION_AI_LIMIT = 10;

/** Most parts in one reply: the brain's MAX_PARTS. */
export const MAX_REPLY_PARTS = 3;
