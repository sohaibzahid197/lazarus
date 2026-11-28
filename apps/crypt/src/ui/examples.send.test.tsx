// Component tests for one-tap examples (judge fixes 3.4): pressing an example
// sends it at once, and the buttons are disabled while sending is disabled.
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptySnapshot } from '../protocol/emptySnapshot';
import type { SimulatorRequest, SimulatorResponse } from '../protocol/wire.types';
import { EXAMPLE_MESSAGES } from './examples';
import { OuijaSimulator } from './OuijaSimulator';

const T0 = 1_767_225_600_000;

interface StubFetch {
  readonly calls: SimulatorRequest[];
  resolve(body: SimulatorResponse): void;
}

/** fetch stub: records each request body and holds its response until `resolve`. */
function stubFetch(): StubFetch {
  const calls: SimulatorRequest[] = [];
  const waiting: ((res: Response) => void)[] = [];
  const fn = (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    calls.push(JSON.parse(typeof init?.body === 'string' ? init.body : '') as SimulatorRequest);
    return new Promise<Response>((resolve) => {
      waiting.push(resolve);
    });
  };
  vi.stubGlobal('fetch', vi.fn(fn));
  return {
    calls,
    resolve(body) {
      waiting.shift()?.(new Response(JSON.stringify(body), { status: 200 }));
    },
  };
}

function helpReply(serverTime: number): SimulatorResponse {
  return {
    kind: 'message',
    parts: [{ text: 'Help text', units: 9, limit: 160 }],
    encoding: 'GSM-7',
    command: 'HELP',
    language: 'en',
    outcome: 'replied',
    deliveryOutcome: null,
    snapshot: emptySnapshot(serverTime),
    repliesLeft: 10,
    sessionLimit: false,
    serverTime,
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
}

function exampleButtons(): HTMLButtonElement[] {
  return EXAMPLE_MESSAGES.map((text) => {
    const el = screen.getByRole('button', { name: text });
    if (!(el instanceof HTMLButtonElement)) throw new Error('example is not a button');
    return el;
  });
}

function outgoingTexts(): string[] {
  return Array.from(document.querySelectorAll('[data-bubble-kind="outgoing"] .bubble__text')).map(
    (el) => el.textContent,
  );
}

describe('Example buttons', () => {
  let user: UserEvent;
  beforeEach(() => {
    vi.useFakeTimers({ now: T0 });
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      value: vi.fn(),
      configurable: true,
      writable: true,
    });
    vi.stubGlobal('jest', { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) });
    user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
  });
  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('sends the example at once and leaves the Compose_Field alone', async () => {
    const f = stubFetch();
    render(<OuijaSimulator />);
    await user.click(screen.getByRole('button', { name: 'HELP' }));
    await settle();
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]).toMatchObject({ type: 'message', body: 'HELP' });
    expect(outgoingTexts()).toEqual(['HELP']);
    const field = screen.getByRole('textbox', { name: 'Message' });
    const value =
      field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement
        ? field.value
        : field.textContent;
    expect(value).toBe('');
  });

  it('disables every example while a request is in flight, then enables them', async () => {
    const f = stubFetch();
    render(<OuijaSimulator />);
    expect(exampleButtons().every((b) => !b.disabled)).toBe(true);
    await user.click(screen.getByRole('button', { name: 'HELP' }));
    await settle();
    expect(exampleButtons().every((b) => b.disabled)).toBe(true);
    // A click on a disabled example sends nothing.
    await user.click(screen.getByRole('button', { name: 'LIST' }));
    await settle();
    expect(f.calls).toHaveLength(1);
    f.resolve(helpReply(T0 + 1_000));
    await settle();
    expect(exampleButtons().every((b) => !b.disabled)).toBe(true);
  });
});
