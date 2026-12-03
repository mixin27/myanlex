import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { segmentBurmeseWords } from '../packages/core/src/words.js';
import {
  evaluationKey,
  evaluationRegistry,
  spansToBoundaries,
} from './nlp-quality-lib.mjs';

/**
 * Runs the engine over each registered evaluation set and writes, per set and
 * case, the predicted internal boundaries (code-point offsets). Scoring is in
 * nlp-quality-lib.mjs. Usage: tsx scripts/nlp-evaluate.ts <out.json>
 *
 * An evaluator turns a text into spans ({ start, end } in code points).
 */
type Spans = readonly { start: number; end: number }[];
const icuWords = new Intl.Segmenter('my', { granularity: 'word' });
const evaluators: Record<string, (text: string) => Spans> = {
  segmentBurmeseWords: (text) => segmentBurmeseWords(text).words,
  // Node's ICU word breaker; its UTF-16 segments converted to code points.
  icu: (text) => {
    let offset = 0;
    return [...icuWords.segment(text)].map(({ segment }) => {
      const start = offset;
      offset += [...segment].length;
      return { start, end: offset };
    });
  },
};

const [output] = process.argv.slice(2);
if (!output) throw new Error('Usage: tsx scripts/nlp-evaluate.ts <out.json>');
const root = resolve(import.meta.dirname, '..');
const predictions: Record<string, number[][]> = {};
for (const entry of evaluationRegistry as {
  path: string;
  evaluator: string;
}[]) {
  const { path, evaluator } = entry;
  const run = evaluators[evaluator];
  if (!run) throw new Error(`No evaluator ${evaluator} for ${path}`);
  const data = JSON.parse(readFileSync(resolve(root, path), 'utf8')) as {
    cases: { text: string }[];
  };
  predictions[evaluationKey(entry)] = data.cases.map((sample) =>
    spansToBoundaries(run(sample.text)),
  );
}
writeFileSync(output, JSON.stringify(predictions));
