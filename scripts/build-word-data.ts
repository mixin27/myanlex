import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';

import { segmentBurmeseSyllables } from '../packages/core/src/syllabification/segment-burmese-syllables.js';
import { validateBurmeseOrthography } from '../packages/core/src/validation/validate-burmese-orthography.js';

/**
 * Builds packages/core/src/segmentation/myword-v1-data.ts from the myWord
 * word dictionaries (docs/linguistic/word-segmentation.md, "Data").
 *
 *   pnpm words:build [--min-bigram 5]
 *
 * Downloads the pinned files into .cache/myword (checked by SHA-256; never
 * overwritten), keeps valid Burmese words, merges canonical-order variants
 * under their NFC form, and keeps bigrams seen at least --min-bigram times.
 */
const COMMIT = 'cae7aa9d38c6283356dc2afc599c62416e8107d1';
const BASE = `https://raw.githubusercontent.com/ye-kyaw-thu/myWord/${COMMIT}/dict_ver1`;
const FILES: Record<string, string> = {
  'unigram-word.txt':
    '924e7ce189c161d8ab67e25085e6c7c38b0cccff50eadbfb756f3bcf118a2e8b',
  'bigram-word.txt.small.aa':
    'bc9a5110aff6250252e252ba3206ff0084c4d281e438abdbb5e223377a0103c2',
  'bigram-word.txt.small.ab':
    'a48cd988f6d56fd173c3ff0b51144746c14df7ec2d424bf44614d5399b029bca',
  'bigram-word.txt.small.ac':
    '77ad184de0557eb0d8dfee060cdb4e9beefaa7e410ec6757da12a4ad9475fdd1',
};
const MAX_SYLLABLES = 10;

const root = resolve(import.meta.dirname, '..');
const cache = resolve(root, '.cache/myword');
const output = resolve(
  root,
  'packages/core/src/segmentation/myword-v1-data.ts',
);
const sha256 = (data: Buffer) =>
  createHash('sha256').update(data).digest('hex');

async function fetchPinned(name: string): Promise<string> {
  const path = resolve(cache, name);
  if (!existsSync(path)) {
    const response = await fetch(`${BASE}/${name}`, {
      redirect: 'error',
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    writeFileSync(path, Buffer.from(await response.arrayBuffer()), {
      flag: 'wx',
    });
  }
  const data = readFileSync(path);
  if (sha256(data) !== FILES[name])
    throw new Error(
      `${name}: SHA-256 mismatch; delete ${path} and check the source.`,
    );
  return data.toString('utf8');
}

/** A dictionary word: valid Burmese syllables only, no digits, ≤10 syllables. */
function burmeseWord(word: string): number | null {
  if (/[၀-၉]/u.test(word)) return null;
  const segments = segmentBurmeseSyllables(word);
  if (
    segments.length === 0 ||
    segments.length > MAX_SYLLABLES ||
    segments.some((segment) => segment.kind !== 'burmese_syllable') ||
    !validateBurmeseOrthography(word).valid
  )
    return null;
  return segments.length;
}

async function main() {
  const { values } = parseArgs({
    options: { 'min-bigram': { type: 'string', default: '5' } },
  });
  const minBigram = Number(values['min-bigram']);
  if (!Number.isInteger(minBigram) || minBigram < 1)
    throw new Error('--min-bigram must be a positive integer.');
  mkdirSync(cache, { recursive: true });

  const unigramText = await fetchPinned('unigram-word.txt');
  const bigramText = (
    await Promise.all(
      Object.keys(FILES)
        .filter((name) => name.startsWith('bigram'))
        .sort()
        .map(fetchPinned),
    )
  ).join('');

  let total = 0;
  const dropped = { invalid: 0 };
  let merged = 0;
  const counts = new Map<string, number>();
  for (const line of unigramText.split('\n')) {
    if (!line) continue;
    const [word = '', count = ''] = line.split('\t');
    const value = Number(count);
    if (!Number.isInteger(value) || value < 1)
      throw new Error(`Unreadable unigram line: ${line}`);
    total += value;
    const key = word.normalize('NFC');
    if (burmeseWord(key) === null) {
      dropped.invalid += 1;
      continue;
    }
    if (counts.has(key)) merged += 1;
    counts.set(key, (counts.get(key) ?? 0) + value);
  }

  const pairs = new Map<string, number>();
  let bigramsRead = 0;
  for (const line of bigramText.split('\n')) {
    if (!line) continue;
    // Python tuple repr: ('first', 'second')<TAB>count
    const match = /^\('(.+)', '(.+)'\)\t(\d+)$/u.exec(line);
    if (!match) continue;
    bigramsRead += 1;
    const first = match[1]!.normalize('NFC');
    const second = match[2]!.normalize('NFC');
    if (!counts.has(first) || !counts.has(second)) continue;
    const key = `${first}\u0000${second}`;
    pairs.set(key, (pairs.get(key) ?? 0) + Number(match[3]));
  }

  // Most frequent first; ties by code point order, so the output is stable.
  const words = [...counts.keys()].sort(
    (left, right) =>
      counts.get(right)! - counts.get(left)! ||
      (left < right ? -1 : left > right ? 1 : 0),
  );
  const index = new Map(words.map((word, position) => [word, position]));
  const bigrams = [...pairs.entries()]
    .filter(([, count]) => count >= minBigram)
    .map(([key, count]) => {
      const [first, second] = key.split('\u0000') as [string, string];
      return [index.get(first)!, index.get(second)!, count] as const;
    })
    .sort((left, right) => left[0] - right[0] || left[1] - right[1]);

  const WORDS = words.join('\n');
  const COUNTS = words.map((word) => counts.get(word)!.toString(36)).join(',');
  // Delta-encoded first index, then second index and count, base 36.
  let previous = 0;
  const BIGRAMS = bigrams
    .map(([first, second, count]) => {
      const delta = first - previous;
      previous = first;
      return `${delta.toString(36)} ${second.toString(36)} ${count.toString(36)}`;
    })
    .join(',');

  const stats = {
    source: `https://github.com/ye-kyaw-thu/myWord/tree/${COMMIT}/dict_ver1`,
    license: 'MIT License, Copyright (c) 2021 Ye Kyaw Thu',
    unigramsRead: unigramText.split('\n').filter(Boolean).length,
    unigramsKept: words.length,
    unigramsDropped: dropped.invalid,
    canonicalVariantsMerged: merged,
    bigramsRead,
    bigramsKept: bigrams.length,
    minBigramCount: minBigram,
    totalWordCount: total,
    maxSyllables: MAX_SYLLABLES,
  };
  const module = `/* eslint-disable */
// Generated by scripts/build-word-data.ts — do not edit by hand.
// Word data for burmese-words-myword-v1, built from the myWord dict_ver1 word
// dictionaries (${stats.source}),
// ${stats.license}. See docs/linguistic/word-segmentation.md and
// THIRD_PARTY_NOTICES.md.
export const MYWORD_V1_STATS = ${JSON.stringify(stats, null, 2)} as const;
export const MYWORD_V1_TOTAL: number = ${total};
export const MYWORD_V1_MAX_SYLLABLES: number = ${MAX_SYLLABLES};
/** Words, most frequent first, separated by \\n. */
export const MYWORD_V1_WORDS: string = ${JSON.stringify(WORDS)};
/** Each word's count in base 36, comma-separated, in WORDS order. */
export const MYWORD_V1_COUNTS: string = ${JSON.stringify(COUNTS)};
/** Bigrams "firstDelta second count" in base 36, comma-separated. */
export const MYWORD_V1_BIGRAMS: string = ${JSON.stringify(BIGRAMS)};
`;
  writeFileSync(output, module);
  console.log(
    JSON.stringify({
      ...stats,
      moduleBytes: Buffer.byteLength(module),
      moduleGzipBytes: gzipSync(module).length,
    }),
  );
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
