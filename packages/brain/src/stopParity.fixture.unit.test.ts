// roman-urdu-gaps: the shared STOP parity fixture, also read by StopKeywordCheckTest.kt.
// _Requirements: 2.4, 2.11, 2.12, 2.13_
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { routeCommand } from './router.js';
import { stopKeywordCheck } from './stopAliases.js';

interface ParityCase {
  readonly body: string;
  readonly stop: boolean;
}

const FIXTURE_PATH = fileURLToPath(new URL('../fixtures/stop-parity.json', import.meta.url));

function isParityCase(value: unknown): value is ParityCase {
  if (typeof value !== 'object' || value === null) return false;
  const { body, stop } = value as Record<string, unknown>;
  return typeof body === 'string' && typeof stop === 'boolean';
}

function loadCases(): readonly ParityCase[] {
  const parsed: unknown = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
  if (!Array.isArray(parsed) || !parsed.every(isParityCase)) {
    throw new Error('stop-parity.json must be a list of { body: string, stop: boolean }');
  }
  return parsed;
}

const CASES = loadCases();

describe('stop-parity.json fixture', () => {
  it('has unique bodies and both outcomes', () => {
    expect(new Set(CASES.map((c) => c.body)).size).toBe(CASES.length);
    expect(CASES.some((c) => c.stop)).toBe(true);
    expect(CASES.some((c) => !c.stop)).toBe(true);
  });

  it.each(CASES.map((c) => [JSON.stringify(c.body), c] as const))(
    'stopKeywordCheck(%s) matches the fixture',
    (_label, c) => {
      expect(stopKeywordCheck(c.body)).toBe(c.stop);
    },
  );

  it('every STOP case also routes STOP in the brain (one-way guarantee, 2.13)', () => {
    for (const c of CASES.filter((x) => x.stop)) {
      expect(routeCommand(c.body).command, JSON.stringify(c.body)).toBe('STOP');
    }
  });
});
