/** A zero-based offset measured in Unicode code points. */
export type CodePointOffset = number;

/** A zero-based, half-open text span: `[start, end)`. */
export interface TextSpan {
  readonly start: CodePointOffset;
  readonly end: CodePointOffset;
}

/** A deterministic scalar category pinned to the project's Unicode data version. */
export type CharacterClass =
  | 'myanmar_letter'
  | 'myanmar_vowel_sign'
  | 'myanmar_medial'
  | 'myanmar_tone_mark'
  | 'myanmar_asat'
  | 'myanmar_virama'
  | 'myanmar_mark'
  | 'myanmar_digit'
  | 'myanmar_punctuation'
  | 'myanmar_symbol'
  | 'ascii_latin_letter'
  | 'ascii_digit'
  | 'ascii_punctuation'
  | 'whitespace'
  | 'other';

export interface ScalarToken extends TextSpan {
  readonly kind: 'scalar';
  readonly text: string;
  readonly codePoint: number;
  readonly characterClass: CharacterClass;
}

export interface KinziToken extends TextSpan {
  readonly kind: 'kinzi';
  readonly text: string;
  readonly codePoints: readonly [0x1004, 0x103a, 0x1039];
}

export interface StackToken extends TextSpan {
  readonly kind: 'stack';
  readonly text: string;
  readonly codePoints: readonly [0x1039, number];
}

/** A lossless token emitted by the Myanmar sequence recognizer. */
export type MyanmarSequenceToken = ScalarToken | KinziToken | StackToken;

export interface NormalizationResult {
  readonly input: string;
  readonly output: string;
  readonly changed: boolean;
  readonly profile: 'unicode-nfc';
}

export type BurmeseSyllableSegmentKind =
  'burmese_syllable' | 'separator' | 'non_myanmar' | 'unsupported_myanmar';

/** A lossless segment emitted by the Burmese orthographic syllabifier. */
export interface BurmeseSyllableSegment extends TextSpan {
  readonly kind: BurmeseSyllableSegmentKind;
  readonly text: string;
}

export type BurmeseOrthographyDiagnosticCode =
  | 'component_order'
  | 'dangling_virama'
  | 'duplicate_component'
  | 'invalid_syllable_start'
  | 'orphan_mark'
  | 'unsupported_myanmar'
  | 'unsupported_stack_target';

export interface BurmeseOrthographyDiagnostic extends TextSpan {
  readonly code: BurmeseOrthographyDiagnosticCode;
  readonly severity: 'error';
  readonly message: string;
}

export interface BurmeseOrthographyValidationResult {
  readonly input: string;
  readonly valid: boolean;
  readonly profile: 'burmese-orthography-v1';
  readonly diagnostics: readonly BurmeseOrthographyDiagnostic[];
}

export type MyanmarEncoding =
  'unicode' | 'zawgyi' | 'mixed' | 'unknown' | 'non_myanmar';

export type MyanmarEncodingSegmentEncoding = 'unicode' | 'zawgyi' | 'unknown';

export interface MyanmarEncodingSegment extends TextSpan {
  readonly text: string;
  readonly encoding: MyanmarEncodingSegmentEncoding;
  readonly zawgyiProbability: number | null;
}

export interface MyanmarEncodingDetectionResult {
  readonly input: string;
  readonly encoding: MyanmarEncoding;
  readonly confidence: number | null;
  readonly profile: 'zawgyi-unicode-v1';
  readonly segments: readonly MyanmarEncodingSegment[];
}

/** An encoding accepted by the explicit Unicode/Zawgyi converter. */
export type MyanmarConversionEncoding = 'unicode' | 'zawgyi';

export interface MyanmarEncodingConversionOptions {
  readonly from: MyanmarConversionEncoding;
  readonly to: MyanmarConversionEncoding;
}

export interface MyanmarEncodingConversionResult extends MyanmarEncodingConversionOptions {
  readonly input: string;
  readonly output: string;
  readonly changed: boolean;
  readonly profile: 'cldr-zawgyi-v1';
}

export type MyanmarTransliterationScheme = 'ala-lc-2011' | 'bgn-pcgn-1970';

/** The versioned profile each scheme is implemented by. */
export type MyanmarTransliterationProfile =
  'ala-lc-2011-mapping-v1' | 'bgn-pcgn-1970-mapping-v1';

export interface MyanmarTransliterationOptions {
  readonly scheme: MyanmarTransliterationScheme;
}

export type MyanmarTransliterationSegmentKind =
  'transliterated' | 'preserved' | 'unsupported';

export interface MyanmarTransliterationSegment extends TextSpan {
  readonly kind: MyanmarTransliterationSegmentKind;
  readonly input: string;
  readonly output: string;
}

export interface MyanmarTransliterationResult {
  readonly input: string;
  readonly output: string;
  readonly scheme: MyanmarTransliterationScheme;
  readonly profile: MyanmarTransliterationProfile;
  readonly complete: boolean;
  readonly segments: readonly MyanmarTransliterationSegment[];
}

export type TextTokenKind =
  | 'burmese_syllable'
  | 'latin_word'
  | 'number'
  | 'punctuation'
  | 'whitespace'
  | 'emoji'
  | 'unsupported_myanmar'
  | 'other';

export type TextTokenScript = 'myanmar' | 'latin' | 'common' | 'unknown';

/** A lossless lexical/script token with Unicode code-point offsets. */
export interface TextToken extends TextSpan {
  readonly kind: TextTokenKind;
  readonly text: string;
  readonly script: TextTokenScript;
}

/**
 * A word segment: a Burmese word, one unknown Burmese syllable, or a
 * non-Burmese token passed through with its token kind.
 */
export type WordSegmentKind =
  'word' | 'unknown_word' | Exclude<TextTokenKind, 'burmese_syllable'>;

export interface WordSegment extends TextSpan {
  readonly kind: WordSegmentKind;
  readonly text: string;
  /** Burmese syllables in a word or unknown word; 0 otherwise. */
  readonly syllables: number;
}

export interface WordSegmentationResult {
  readonly input: string;
  readonly profile: 'burmese-words-myword-v1';
  readonly words: readonly WordSegment[];
}

export type DetectedTextScript = 'myanmar' | 'latin';

export interface TextTokenizationResult {
  readonly input: string;
  readonly profile: 'myanmar-script-tokens-v1';
  readonly tokens: readonly TextToken[];
  readonly scripts: readonly DetectedTextScript[];
  readonly mixedScript: boolean;
}

/**
 * A number as a decimal string (`-1234.5`): no leading zeros, no trailing
 * fraction zeros, at most 18 integer and 18 fraction digits.
 */
export type BurmeseNumberValue = string;

/** `digits`: Myanmar digits (`၁၂,၃၄၅`); `words`: spelled out. */
export type BurmeseNumberStyle = 'digits' | 'words';

export interface BurmeseNumberFormatOptions {
  readonly style: BurmeseNumberStyle;
}

export interface BurmeseNumberFormatResult {
  readonly value: BurmeseNumberValue;
  readonly style: BurmeseNumberStyle;
  readonly profile: 'burmese-numbers-v1';
  readonly output: string;
}

export interface BurmeseNumberParseResult {
  readonly input: string;
  readonly profile: 'burmese-numbers-v1';
  /** The number read, or `null` when the text is not one. */
  readonly value: BurmeseNumberValue | null;
  /** The form read, or `null` when the text is not a number. */
  readonly form: BurmeseNumberStyle | null;
}

/** A calendar date, ISO 8601 `YYYY-MM-DD`, years 0001 to 9999. */
export type IsoCalendarDate = string;

/** CLDR `my` date format lengths. */
export type BurmeseDateStyle = 'full' | 'long' | 'medium' | 'short';

export interface BurmeseDateFormatOptions {
  readonly style: BurmeseDateStyle;
}

export interface BurmeseDateFormatResult {
  readonly date: IsoCalendarDate;
  readonly style: BurmeseDateStyle;
  readonly profile: 'burmese-gregorian-dates-v1';
  readonly output: string;
}

export interface BurmeseDateParseResult {
  readonly input: string;
  readonly profile: 'burmese-gregorian-dates-v1';
  /** The date read, or `null` when the text is not a date. */
  readonly value: IsoCalendarDate | null;
}

/** How a search key splits text into terms. */
export type SearchKeyUnit = 'syllable' | 'word';

export interface SearchKeyOptions {
  /** The text's encoding; never detected. Default `unicode`. */
  readonly from?: 'unicode' | 'zawgyi';
  /** Terms are written syllables (default) or dictionary words. */
  readonly unit?: SearchKeyUnit;
  /** Adds BGN/PCGN 1970 romanized keys. Default `false`. */
  readonly romanize?: boolean;
}

export type SearchKeyTermKind =
  | 'burmese_syllable'
  | 'word'
  | 'unknown_word'
  | 'number'
  | 'latin_word'
  | 'emoji'
  | 'unsupported_myanmar'
  | 'other';

/** One indexed term: its original characters and span, and its keys. */
export interface SearchKeyTerm extends TextSpan {
  readonly text: string;
  readonly kind: SearchKeyTermKind;
  readonly key: string;
  /** The romanized key, or `null` when not requested or not available. */
  readonly romanized: string | null;
}

export interface SearchKeyResult {
  readonly input: string;
  readonly profile: 'burmese-search-keys-v1';
  /** The Unicode text the term spans point into. */
  readonly text: string;
  readonly from: 'unicode' | 'zawgyi';
  readonly unit: SearchKeyUnit;
  /** Every term's key, joined by one space. */
  readonly key: string;
  /** Every term's romanized key (or key), joined by one space; `null` unless requested. */
  readonly romanized: string | null;
  readonly terms: readonly SearchKeyTerm[];
}
