/**
 * Burmese word segmentation for the application service
 * (`@myanlex/application/words`). Pass it to createMyanLexApplication:
 *
 *   createMyanLexApplication({ wordSegmenter: segmentBurmeseWords })
 *
 * It also carries exact lookup in the same word list: isKnownWord and
 * knownWords. A separate entry point so that consumers that don't use words
 * never load the word data.
 */
export {
  isKnownWord,
  knownWords,
  MYWORD_V1_STATS,
  segmentBurmeseWords,
  WORD_SEGMENTATION_PROFILE,
} from '@myanlex/core/words';
