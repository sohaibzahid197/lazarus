// Lazarus brain MCP server (stdio).
// Lets Kiro try SMS inputs against the real brain code: how a message is routed,
// how a reply splits into SMS parts, how a reminder time is read, and whether a
// text trips a scam rule. Pure functions only: no Gemini calls, no network, no keys.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  countCodeUnits,
  detectEncoding,
  detectScamSignal,
  parseReminder,
  printTimeExpression,
  resolveDueTime,
  routeCommand,
  splitSms,
} from '../../packages/brain/src/index.ts';

const PK_OFFSET_MS = 5 * 60 * 60 * 1000;

/** Format an instant as Pakistan time, e.g. "2026-11-29 09:00 PKT". */
export function pkTime(ms: number): string {
  return `${new Date(ms + PK_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ')} PKT`;
}

export function splitTool(text: string) {
  const parts = splitSms(text);
  return {
    encoding: detectEncoding(text),
    partCount: parts.length,
    parts: parts.map((part) => ({ text: part, units: countCodeUnits(part, detectEncoding(part)) })),
  };
}

export function routeTool(message: string) {
  return routeCommand(message);
}

export function reminderTool(message: string, receivedAt: number) {
  const routed = routeCommand(message);
  if (routed.command !== 'REMIND') return { routed, note: 'Not routed to REMIND, so no reminder is parsed.' };
  const parsed = parseReminder(routed.argument);
  if (!parsed.ok) return { routed, parsed };
  const resolved = resolveDueTime(parsed.expr, receivedAt);
  return {
    routed,
    time: printTimeExpression(parsed.expr),
    text: parsed.text,
    receivedAt: pkTime(receivedAt),
    due: resolved.ok ? pkTime(resolved.dueAt) : resolved.error,
  };
}

export function scamTool(text: string) {
  return { signal: detectScamSignal(text) };
}

export function createServer(): McpServer {
  const server = new McpServer({ name: 'lazarus-brain', version: '0.0.1' });
  const json = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] });

  server.registerTool(
    'route_command',
    {
      description: 'Route one incoming SMS the way the gateway does: command (HELP, STOP, REMIND, QUESTION...), argument and language (en, roman-ur, ur).',
      inputSchema: { message: z.string().describe('The SMS text as a person would send it') },
    },
    async ({ message }) => json(routeTool(message)),
  );

  server.registerTool(
    'split_sms',
    {
      description: 'Split a reply into the SMS parts the gateway would send, with the encoding (GSM-7 or UCS-2) and code units per part.',
      inputSchema: { text: z.string().describe('The reply text') },
    },
    async ({ text }) => json(splitTool(text)),
  );

  server.registerTool(
    'parse_reminder',
    {
      description: 'Route an SMS and, if it is a REMIND, parse the time and text and resolve the due time in Pakistan time.',
      inputSchema: {
        message: z.string().describe('The whole SMS, e.g. "yaad dilao kal 9 baje dawai"'),
        receivedAt: z.string().optional().describe('ISO time the SMS arrived; defaults to now'),
      },
    },
    async ({ message, receivedAt }) => json(reminderTool(message, receivedAt ? Date.parse(receivedAt) : Date.now())),
  );

  server.registerTool(
    'scam_signal',
    {
      description: 'Check a text against the fixed scam rules (credentials, prize, urgent payment). A hit forces LIKELY SCAM without calling the AI.',
      inputSchema: { text: z.string().describe('The suspicious message') },
    },
    async ({ text }) => json(scamTool(text)),
  );

  return server;
}

if (import.meta.main) {
  await createServer().connect(new StdioServerTransport());
}
