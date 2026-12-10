/**
 * Burmese word segmentation and word list lookup (`@myanlex/core/words`). A
 * separate entry point: it carries the myWord word data (about 1 MB gzipped),
 * which the main entry and its other users never load.
 */
export { isKnownWord, knownWords } from './segmentation/known-words.js';
export {
  segmentBurmeseWords,
  WORD_SEGMENTATION_PROFILE,
} from './segmentation/segment-burmese-words.js';
export { MYWORD_V1_STATS } from './segmentation/myword-v1-data.js';
export type {
  WordSegment,
  WordSegmentKind,
  WordSegmentationResult,
} from '@myanlex/types';
