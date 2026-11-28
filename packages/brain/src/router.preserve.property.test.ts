// Feature: roman-urdu-gaps, Property 5: Routing outside C is unchanged
//
// For any body where isC1 and isC3 are false, routeCommand deep-equals the
// Legacy snapshot (src/legacy/router.legacy.ts).
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { GATEWAY_PBT_OPTIONS } from './gateway.arbitraries.js';
import { routeCommand as routeCommandLegacy } from './legacy/router.legacy.js';
import { FILLER_TOKENS, MESSAGING_WORDS, isC1, isC3 } from './roman-urdu-gaps.predicates.js';
import { routeCommand } from './router.js';
import {
  aliasArb,
  anyText,
  caseMutate,
  markerArb,
  plainLatinWordArb,
  punctArb,
} from './router.arbitraries.js';

const wordArb: fc.Arbitrary<string> = fc.oneof(
  plainLatinWordArb,
  markerArb,
  aliasArb,
  fc.constantFrom(...FILLER_TOKENS, ...MESSAGING_WORDS, 'mat', 'bhejo', 'bhejein', '8pm', 'kal', '1', 'مت', 'بھیجو'),
);

const tailArb: fc.Arbitrary<string> = fc
  .array(wordArb, { maxLength: 6 })
  .map((words) => (words.length === 0 ? '' : ` ${words.join(' ')}`));

const decoratedAliasArb: fc.Arbitrary<string> = aliasArb.chain((a) =>
  fc.tuple(caseMutate(a), punctArb).map(([w, p]) => w + p),
);

function expectLegacy(body: string): void {
  fc.pre(!isC1(body) && !isC3(body));
  expect(routeCommand(body)).toEqual(routeCommandLegacy(body));
}

describe('Property 5: Routing outside C is unchanged', () => {
  /** **Validates: Requirements 3.4, 3.5, 3.13** */
  it('alias-first bodies (incl. alias + filler, alias + alias) equal Legacy', () => {
    fc.assert(
      fc.property(decoratedAliasArb, tailArb, (a, tail) => expectLegacy(a + tail)),
      GATEWAY_PBT_OPTIONS,
    );
  });

  /** **Validates: Requirements 3.4** */
  it('alias followed by a Filler_Token equals Legacy', () => {
    fc.assert(
      fc.property(decoratedAliasArb, fc.constantFrom(...FILLER_TOKENS), tailArb, (a, f, tail) =>
        expectLegacy(`${a} ${f}${tail}`),
      ),
      GATEWAY_PBT_OPTIONS,
    );
  });

  /** **Validates: Requirements 3.14** */
  it('band or بند after the first word equals Legacy', () => {
    fc.assert(
      fc.property(
        fc.oneof(plainLatinWordArb, markerArb),
        fc.array(fc.oneof(plainLatinWordArb, markerArb), { maxLength: 3 }),
        fc.constantFrom('band', 'بند', 'Band'),
        tailArb,
        (first, mid, b, tail) => expectLegacy([first, ...mid, b].join(' ') + tail),
      ),
      GATEWAY_PBT_OPTIONS,
    );
  });

  /** **Validates: Requirements 3.5** */
  it('anyText unicode bodies equal Legacy', () => {
    fc.assert(fc.property(anyText, expectLegacy), GATEWAY_PBT_OPTIONS);
  });

  it.each([
    ['yaad mat bhejo', 'REMIND'],
    ['dukaan kab band hoti hai', 'QUESTION'],
    ['bhejo mat', 'QUESTION'],
    ['band karo', 'STOP'],
    ['madad chahiye', 'HELP'],
  ] as const)('example %s routes %s, as Legacy', (body, command) => {
    expect(routeCommand(body)).toEqual(routeCommandLegacy(body));
    expect(routeCommand(body).command).toBe(command);
  });
});
