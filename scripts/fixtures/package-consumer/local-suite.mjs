// Project-authored transport fixtures, MIT. Not independently reviewed linguistic evidence.
export function localSuite(application, core) {
  const app = application.createMyanLexApplication();
  const text = 'က😀';
  const calls = [
    ['detectText', { text }],
    ['normalizeText', { text: 'ဦ' }],
    [
      'convertText',
      { text: 'က', from: 'unicode', to: 'unicode', validateSource: true },
    ],
    ['syllabifyText', { text }],
    ['validateOrthography', { text }],
    ['transliterateText', { text, scheme: 'ala-lc-2011' }],
    ['tokenizeText', { text }],
    [
      'batchSyllabify',
      {
        items: [
          { id: 'ok', text },
          { id: 'bad', text: '\ud800' },
        ],
      },
    ],
    [
      'batchTransliterate',
      {
        items: [
          { id: 'ok', text },
          { id: 'bad', text: '\ud800' },
        ],
        scheme: 'ala-lc-2011',
      },
    ],
    [
      'convertText',
      { text: 'က', from: 'unicode', to: 'zawgyi', validateSource: true },
    ],
    ['normalizeText', { text: '\ud800' }],
    ['normalizeText', { text: 'x'.repeat(100_001) }],
    [
      'convertText',
      { text: 'မြန်မာ', from: 'unicode', to: 'zawgyi', validateSource: true },
    ],
    [
      'convertText',
      { text: 'ျမန္မာ', from: 'zawgyi', to: 'unicode', validateSource: true },
    ],
    // Appended so the positions asserted in node.mjs stay put.
    ...[
      'batchDetect',
      'batchNormalize',
      'batchValidateOrthography',
      'batchTokenize',
    ].map((method) => [
      method,
      {
        items: [
          { id: 'ok', text },
          { id: 'bad', text: '\ud800' },
        ],
      },
    ]),
    [
      'batchConvert',
      {
        items: [
          { id: 'zg', text: 'ျမန္မာ', from: 'zawgyi', to: 'unicode' },
          {
            id: 'checked',
            text: 'မြန်မာ',
            from: 'zawgyi',
            to: 'unicode',
            validateSource: true,
          },
        ],
      },
    ],
    // Engine phases E4–E6, appended for the same reason. Inputs are corpus
    // cases; node.mjs checks their corpus answers.
    ['formatNumber', { value: '1', style: 'words' }],
    ['parseNumber', { text: '၇' }],
    ['formatDate', { date: '2026-12-04', style: 'full' }],
    ['parseDate', { text: '၂၀၂၆ ဒီဇင်ဘာ ၄၊ သောကြာ' }],
    ['transliterateText', { text: 'ရန်ကုန်', scheme: 'bgn-pcgn-1970' }],
    ['createSearchKey', { text: '၀န်' }],
    [
      'batchSearchKeys',
      {
        items: [
          { id: 'ok', text: '၀န်' },
          { id: 'bad', text: '\ud800' },
        ],
      },
    ],
  ];
  return {
    core: core.normalizeUnicode('ဦ'),
    results: run(application, app, calls),
  };
}

/**
 * The word entry (`@myanlex/application/words`), loaded separately so the
 * main entry never carries the word data.
 */
export function wordSuite(application, words) {
  const app = application.createMyanLexApplication({
    wordSegmenter: words.segmentBurmeseWords,
  });
  return {
    profile: words.WORD_SEGMENTATION_PROFILE,
    results: run(application, app, [
      ['segmentWords', { text: 'မြန်မာနိုင်ငံ' }],
      [
        'batchSegmentWords',
        {
          items: [
            { id: 'ok', text: 'ရန်ကုန်မြို့' },
            { id: 'bad', text: '\ud800' },
          ],
        },
      ],
      ['createSearchKey', { text: 'မြန်မာ', unit: 'word', romanize: true }],
    ]),
    // Word list lookup (corpus word-lookup cases two-syllable-word,
    // nfc-variant-asat-first, leading-space, zawgyi-input, listed-compound).
    lookup: [
      'မြန်မာ',
      '\u1000\u103c\u100a\u103a\u1037',
      ' မြန်မာ',
      'ျမန္မာ',
      'မြန်မာနိုင်ငံ',
    ].map((text) => words.isKnownWord(text)),
    knownWords: words.knownWords().length,
  };
}

function run(application, app, calls) {
  return calls.map(([method, request]) => {
    try {
      return { method, result: app[method](request) };
    } catch (error) {
      if (!(error instanceof application.ApplicationInputError)) throw error;
      return { method, error: error.code };
    }
  });
}
