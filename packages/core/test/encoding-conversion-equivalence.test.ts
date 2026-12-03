import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { convertMyanmarEncoding } from '../src/index.js';
import {
  getAllRulesU2Z,
  getAllRulesZ2U,
  type TransliterationRule,
} from '../src/conversion/google-zawgyi-rules.js';

/**
 * The conversion engine was rewritten for linear time (sticky matching and a
 * look-ahead for positions no rule can match). This is the original
 * slice-and-replace engine, kept as the reference: the rewrite must produce
 * byte-identical output for the same rules.
 */
function referencePhase(
  rules: readonly TransliterationRule[],
  input: string,
): string {
  let output = '';
  let remaining = input;
  let atStart = true;
  while (remaining.length > 0) {
    let matched = false;
    for (const rule of rules) {
      if (rule.matchOnStart === true && !atStart) continue;
      const match = remaining.match(rule.p);
      if (match === null) continue;
      matched = true;
      const rightLength = remaining.length - match[0].length;
      remaining = remaining.replace(rule.p, rule.s);
      const replacementEnd = remaining.length - rightLength;
      if (rule.revisit === undefined) {
        output += remaining.slice(0, replacementEnd);
        remaining = remaining.slice(replacementEnd);
      }
    }
    if (!matched) {
      output += remaining[0];
      remaining = remaining.slice(1);
    }
    atStart = false;
  }
  return output;
}

const reference = {
  zawgyi: getAllRulesZ2U(),
  unicode: getAllRulesU2Z(),
};
const referenceConvert = (input: string, from: 'zawgyi' | 'unicode') =>
  reference[from].reduce((text, rules) => referencePhase(rules, text), input);

/** Deterministic pseudo-random strings weighted towards Myanmar text. */
function* samples(count: number) {
  let seed = 0x6d796c78;
  const next = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0);
  const pieces = [
    'မြန်မာ',
    'နိုင်ငံ',
    'အင်္ဂလိပ်',
    'ကုမ္ပဏီ',
    'ရွှေ',
    'ေျပာ',
    'ၿမိဳ႕',
    'ႏိုင္ငံ',
    'ေက်ာင္း',
    '၀',
    '၄',
    '၁၂၃',
    '၊',
    '။',
    ' ',
    '​',
    'abc',
    '😀',
  ];
  for (let index = 0; index < count; index += 1) {
    let text = '';
    const parts = 1 + (next() % 10);
    for (let part = 0; part < parts; part += 1) {
      const roll = next() % 10;
      text +=
        roll < 6
          ? pieces[next() % pieces.length]
          : roll < 9
            ? String.fromCodePoint(0x1000 + (next() % 0xa0))
            : String.fromCodePoint(0x20 + (next() % 0x5f));
    }
    yield text;
  }
}

describe('conversion engine equivalence', () => {
  const corpus = JSON.parse(
    readFileSync(
      new URL('../../../corpus/encoding/conversion-v1.json', import.meta.url),
      'utf8',
    ),
  ) as { cases: { input: string; expected: string }[] };

  it('matches the reference engine on every corpus input, both ways', () => {
    for (const { input, expected } of corpus.cases)
      for (const from of ['zawgyi', 'unicode'] as const)
        for (const text of [input, expected])
          expect(
            convertMyanmarEncoding(text, {
              from,
              to: from === 'zawgyi' ? 'unicode' : 'zawgyi',
            }).output,
          ).toBe(referenceConvert(text, from));
  });

  it('matches the reference engine on 10,000 seeded random strings', () => {
    let differences = 0;
    for (const text of samples(10_000))
      for (const from of ['zawgyi', 'unicode'] as const) {
        const output = convertMyanmarEncoding(text, {
          from,
          to: from === 'zawgyi' ? 'unicode' : 'zawgyi',
        }).output;
        if (output !== referenceConvert(text, from)) differences += 1;
      }
    expect(differences).toBe(0);
  });

  it('runs in linear time: ten times the text takes far less than 100 times as long', () => {
    const unit = 'မြန်မာနိုင်ငံ ေျပာၿမိဳ႕ ';
    // The fastest of three runs, to keep scheduling noise out of the ratio.
    const time = (size: number) => {
      const text = unit.repeat(size);
      let best = Infinity;
      for (let run = 0; run < 3; run += 1) {
        const started = performance.now();
        convertMyanmarEncoding(text, { from: 'zawgyi', to: 'unicode' });
        best = Math.min(best, performance.now() - started);
      }
      return best;
    };
    time(200); // warm up
    const small = Math.max(time(200), 0.5);
    const large = time(2_000);
    // Quadratic growth would be ~100x; allow generous noise for CI.
    expect(large / small).toBeLessThan(40);
  });
});
