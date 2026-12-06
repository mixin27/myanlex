// Public documentation only: no credentials or session data.
export const languageExamples = [
  {
    path: '/text/detect',
    title: 'Detect encoding',
    body: { text: 'မြန်မာစာ' },
    note: 'Advisory and non-mutating. unknown is legitimate; mixed describes separate runs with opposing evidence, not reliable boundaries inside one uninterrupted run.',
  },
  {
    path: '/text/normalize',
    title: 'Normalize safely',
    body: { text: 'က' },
    note: 'NFC only. No Zawgyi conversion, spelling repair, whitespace removal or strict/search profiles. Normalization can change code-point counts; calculate subsequent offsets from its output.',
  },
  {
    path: '/text/convert',
    title: 'Convert explicitly',
    body: { text: 'မဂၤလာပါ', from: 'zawgyi', to: 'unicode' },
    note: 'Both directions must be unicode or zawgyi. Never treat unknown or mixed detection as a known source encoding. Preserve originals; exact round trips are not guaranteed.',
  },
  {
    path: '/syllabify',
    title: 'Split written syllables',
    body: { text: 'က😀' },
    note: 'Lossless orthographic segments, not dictionary words or pronunciation analysis. Unsupported Myanmar text is preserved, not interpreted as Burmese.',
  },
  {
    path: '/orthography/validate',
    title: 'Check structure',
    body: { text: 'က' },
    note: 'Returns valid and diagnostics without modifying text. valid means no supported structural violation, not correct spelling or meaning.',
  },
  {
    path: '/transliterate',
    title: 'Map to Latin',
    body: { text: 'မြန်မာ', scheme: 'ala-lc-2011' },
    note: 'The scheme is required. This deterministic mapping produces mranʻmā, not a translation or pronunciation guide. Unsupported spans are preserved and complete becomes false. Contextual cataloging decisions are outside this profile.',
  },
  {
    path: '/transliterate',
    title: 'Romanize a place name (BGN/PCGN)',
    body: { text: 'ရန်ကုန်', scheme: 'bgn-pcgn-1970' },
    note: 'Produces yan-gôn: sounds rather than letters, voicing inside the word and a hyphen between n and g. Each run of Burmese syllables is one word, so romanize one name at a time.',
  },
  {
    path: '/tokenize',
    title: 'Tokenize mixed text',
    body: { text: 'က😀' },
    note: 'Lossless script/lexical tokens, not Burmese dictionary word segmentation. Latin recognition is ASCII-only. mixedScript describes recognized Myanmar and Latin scripts only.',
  },
  {
    path: '/numbers/format',
    title: 'Write a number in Burmese',
    body: { value: '12345', style: 'words' },
    note: 'Produces တစ်သောင်းနှစ်ထောင့်သုံးရာ့လေးဆယ်ငါး (CLDR my). The value is a decimal string, never rounded; style digits gives ၁၂,၃၄၅.',
  },
  {
    path: '/numbers/parse',
    title: 'Read a Burmese number',
    body: { text: '၁၂,၃၄၅' },
    note: 'Returns value 12345 and form digits. Text that is not one number in Myanmar digits or the CLDR spelled-out form gives null, never a guess.',
  },
  {
    path: '/dates/format',
    title: 'Write a date in Burmese',
    body: { date: '2026-12-04', style: 'full' },
    note: 'Produces ၂၀၂၆ ဒီဇင်ဘာ ၄၊ သောကြာ with the CLDR my full pattern. Gregorian calendar only, no times or time zones.',
  },
  {
    path: '/dates/parse',
    title: 'Read a Burmese date',
    body: { text: '၂၀၂၆ ဒီဇင်ဘာ ၄' },
    note: 'Returns value 2026-12-04. Reads the full, long and medium styles; the short style’s two-digit year is never read.',
  },
  {
    path: '/search-keys',
    title: 'Key text for search',
    body: { text: 'ရန်ကုန်', unit: 'word', romanize: true },
    note: 'Returns key ရန်ကုန် and romanized key yangon. Keys fold mark order, NFC, a digit zero typed for wa, zero width spaces, Myanmar digits and Latin case and diacritics; they are for matching, never corrections. Key queries with the same options as documents.',
  },
  {
    path: '/batch/syllabify',
    title: 'Batch syllabification',
    body: {
      items: [
        { id: 'first', text: 'က' },
        { id: 'invalid', text: '\ud800' },
      ],
    },
    note: 'Ordered results contain success or an item error. The escaped lone surrogate intentionally demonstrates invalid_unicode; HTTP 200 can contain failures.',
  },
  {
    path: '/batch/transliterate',
    title: 'Batch transliteration',
    body: { items: [{ id: 'first', text: 'က' }], scheme: 'ala-lc-2011' },
    note: 'One explicit scheme applies to all items. Inspect every result instead of treating HTTP success as complete batch success.',
  },
  {
    path: '/batch/convert',
    title: 'Batch conversion',
    body: {
      items: [
        { id: 'legacy', text: 'ျမန္မာ', from: 'zawgyi', to: 'unicode' },
        {
          id: 'checked',
          text: 'မြန်မာ',
          from: 'zawgyi',
          to: 'unicode',
          validateSource: true,
        },
      ],
    },
    note: 'Each item carries its own direction and source check. The second item fails with encoding_mismatch because its source is already Unicode; the first still converts.',
  },
] as const;

export const firstRequest = `# Set MYANLEX_API_KEY securely in your environment first.
# Do not enable shell tracing or commit credentials.
export MYANLEX_API_URL=http://localhost:3001/v1
printf 'Authorization: Bearer %s\\n' "$MYANLEX_API_KEY" | \\
  curl --silent --show-error --fail-with-body --max-time 30 \\
  --header @- --header 'Content-Type: application/json' \\
  --data '{"text":"က😀"}' "$MYANLEX_API_URL/syllabify"`;

export const firstResponse = {
  input: 'က😀',
  profile: 'burmese-orthographic-v1',
  segments: [
    { text: 'က', start: 0, end: 1, kind: 'burmese_syllable' },
    { text: '😀', start: 1, end: 2, kind: 'non_myanmar' },
  ],
};
