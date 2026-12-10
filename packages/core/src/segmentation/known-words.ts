import { normalizeUnicode } from '../normalization/normalize-unicode.js';
import { loadLexicon } from './myword-v1-lexicon.js';

/**
 * Whether `text`, in its NFC form, is exactly one entry of the
 * `burmese-words-myword-v1` word list (docs/linguistic/word-segmentation.md,
 * "Word list lookup"). No trimming, no Zawgyi conversion, no splitting.
 */
export function isKnownWord(text: string): boolean {
  return loadLexicon().words.has(normalizeUnicode(text).output);
}

/**
 * Every entry of the `burmese-words-myword-v1` word list, in NFC form, most
 * frequent first. The same frozen array on every call.
 */
export function knownWords(): readonly string[] {
  return loadLexicon().list;
}
