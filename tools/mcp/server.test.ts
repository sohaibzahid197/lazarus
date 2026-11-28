// End-to-end test: start the server over stdio and call every tool through a real MCP client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

async function withClient(run: (client: Client) => Promise<void>) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', '../../packages/brain/scripts/ts-resolve.mjs', 'server.ts'],
    cwd: import.meta.dirname,
  });
  const client = new Client({ name: 'lazarus-mcp-test', version: '0.0.1' });
  await client.connect(transport);
  try {
    await run(client);
  } finally {
    await client.close();
  }
}

async function call(client: Client, name: string, args: Record<string, string>) {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content as { type: string; text: string }[];
  return JSON.parse(first.text);
}

test('lists the four tools', async () => {
  await withClient(async (client) => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ['parse_reminder', 'route_command', 'scam_signal', 'split_sms']);
  });
});

test('every tool answers with the brain result', async () => {
  await withClient(async (client) => {
    const stop = await call(client, 'route_command', { message: 'please stop sending me messages' });
    assert.equal(stop.command, 'STOP');

    const urdu = await call(client, 'split_sms', { text: 'آ'.repeat(100) });
    assert.equal(urdu.encoding, 'UCS-2');
    assert.equal(urdu.partCount, 2);

    const reminder = await call(client, 'parse_reminder', {
      message: 'yaad dilao kal 9 baje dawai',
      receivedAt: '2026-11-28T10:00:00Z',
    });
    assert.equal(reminder.text, 'dawai');
    assert.equal(reminder.due, '2026-11-29 09:00 PKT');

    const scam = await call(client, 'scam_signal', { text: 'You won a prize, send your PIN to claim it' });
    assert.notEqual(scam.signal, null);
  });
});
