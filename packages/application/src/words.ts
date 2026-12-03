/**
 * Burmese word segmentation for the application service
 * (`@myanlex/application/words`). Pass it to createMyanLexApplication:
 *
 *   createMyanLexApplication({ wordSegmenter: segmentBurmeseWords })
 *
 * A separate entry point so that consumers that don't segment words never
 * load the word data.
 */
export {
  MYWORD_V1_STATS,
  segmentBurmeseWords,
  WORD_SEGMENTATION_PROFILE,
} from '@myanlex/core/words';
