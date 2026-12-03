import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { evaluationRegistry, spansToBoundaries } from './nlp-quality-lib.mjs';

/**
 * Runs the engine over each registered evaluation set and writes, per set and
 * case, the predicted internal boundaries (code-point offsets). Scoring is in
 * nlp-quality-lib.mjs. Usage: tsx scripts/nlp-evaluate.ts <out.json>
 *
 * An evaluator turns a text into spans ({ start, end } in code points). E2
 * (word segmentation) adds the first one.
 */
const evaluators: Record<
  string,
  (text: string) => readonly { start: number; end: number }[]
> = {};

const [output] = process.argv.slice(2);
if (!output) throw new Error('Usage: tsx scripts/nlp-evaluate.ts <out.json>');
const root = resolve(import.meta.dirname, '..');
const predictions: Record<string, number[][]> = {};
for (const { path, evaluator } of evaluationRegistry as {
  path: string;
  evaluator: string;
}[]) {
  const run = evaluators[evaluator];
  if (!run) throw new Error(`No evaluator ${evaluator} for ${path}`);
  const data = JSON.parse(readFileSync(resolve(root, path), 'utf8')) as {
    cases: { text: string }[];
  };
  predictions[path] = data.cases.map((sample) =>
    spansToBoundaries(run(sample.text)),
  );
}
writeFileSync(output, JSON.stringify(predictions));
