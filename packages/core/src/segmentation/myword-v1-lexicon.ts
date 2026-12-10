import {
  MYWORD_V1_BIGRAMS,
  MYWORD_V1_COUNTS,
  MYWORD_V1_WORDS,
} from './myword-v1-data.js';

/**
 * The myWord lexicon, decoded on first use: the word list in data order,
 * word -> count, and "previous\0word" -> count for the bigrams kept (see
 * build-word-data.ts).
 */
export interface Lexicon {
  readonly list: readonly string[];
  readonly words: ReadonlyMap<string, number>;
  readonly bigrams: ReadonlyMap<string, number>;
}

let lexicon: Lexicon | undefined;

export function loadLexicon(): Lexicon {
  if (lexicon) return lexicon;
  const list = Object.freeze(MYWORD_V1_WORDS.split('\n'));
  const counts = MYWORD_V1_COUNTS.split(',');
  const words = new Map<string, number>();
  for (const [index, word] of list.entries())
    words.set(word, parseInt(counts[index]!, 36));
  const bigrams = new Map<string, number>();
  let first = 0;
  for (const entry of MYWORD_V1_BIGRAMS.split(',')) {
    const [delta, second, count] = entry.split(' ');
    first += parseInt(delta!, 36);
    bigrams.set(
      `${list[first]!}\u0000${list[parseInt(second!, 36)]!}`,
      parseInt(count!, 36),
    );
  }
  lexicon = { list, words, bigrams };
  return lexicon;
}
