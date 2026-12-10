import { createHash } from 'node:crypto';

export const corpusRegistry = [
  [
    'character-classification/unicode-17',
    'character-classification',
    'classifyCodePoint',
  ],
  [
    'sequence-recognition/burmese-v1',
    'sequence-recognition',
    'scanMyanmarSequences',
  ],
  ['normalization/unicode-nfc', 'normalization', 'normalizeUnicode'],
  [
    'syllabification/burmese-orthographic-v1',
    'syllabification',
    'segmentBurmeseSyllables',
  ],
  [
    'orthography-validation/burmese-v1',
    'orthography-validation',
    'validateBurmeseOrthography',
  ],
  ['encoding/detection-v1', 'encoding-detection', 'detectMyanmarEncoding'],
  ['encoding/conversion-v1', 'encoding-conversion', 'convertMyanmarEncoding'],
  ['transliteration/ala-lc-2011', 'transliteration', 'transliterateMyanmar'],
  [
    'transliteration/bgn-pcgn-1970',
    'transliteration',
    'transliterateMyanmar (bgn-pcgn-1970)',
    'transliteration-bgn-pcgn.test.ts',
  ],
  ['tokenization/myanmar-script-tokens-v1', 'tokenization', 'tokenizeText'],
  [
    'word-segmentation/burmese-words-myword-v1',
    'word-segmentation',
    'segmentBurmeseWords',
  ],
  ['word-lookup/burmese-known-words-myword-v1', 'word-lookup', 'isKnownWord'],
  ['numbers/burmese-numbers-v1', 'burmese-numbers', 'burmese numbers'],
  [
    'dates/burmese-gregorian-dates-v1',
    'burmese-dates',
    'burmese gregorian dates',
  ],
  ['search-keys/burmese-search-keys-v1', 'search-keys', 'burmese search keys'],
].map(([path, feature, suite, testFile = `${feature}.test.ts`]) => ({
  path: `corpus/${path}.json`,
  feature,
  testFile,
  suite,
}));

/**
 * Held-out evaluation sets: gold segmentations scored by boundary precision,
 * recall and F1, kept apart from the regression corpus (whose cases must all
 * pass). Each entry names the evaluator `scripts/nlp-evaluate.ts` runs. Word
 * segmentation (E2) registers the first one.
 */
export const evaluationRegistry = [
  {
    path: 'corpus/evaluation/burmese-words-draft-v1.json',
    feature: 'word-segmentation',
    evaluator: 'segmentBurmeseWords',
  },
  // Node's ICU word breaker on the same gold data, for comparison only: its
  // result depends on the runtime's ICU version and never gates.
  {
    path: 'corpus/evaluation/burmese-words-draft-v1.json',
    feature: 'word-segmentation',
    evaluator: 'icu',
    reference: true,
  },
];

/** The key of one evaluator's predictions for one evaluation set. */
export const evaluationKey = ({ path, evaluator }) => `${path}#${evaluator}`;

/**
 * Internal boundaries of a segmentation: the code-point offsets where one
 * segment ends and the next starts (never 0 or the text's length).
 */
export function spansToBoundaries(spans) {
  const boundaries = new Set();
  const end = spans.reduce((last, span) => Math.max(last, span.end), 0);
  for (const span of spans) if (span.start > 0) boundaries.add(span.start);
  for (const span of spans) if (span.end < end) boundaries.add(span.end);
  return [...boundaries].sort((left, right) => left - right);
}

/** Gold boundaries of a case given as its segments' texts, in order. */
export function segmentsToBoundaries(segments) {
  const boundaries = [];
  let offset = 0;
  for (const [index, segment] of segments.entries()) {
    offset += [...segment].length;
    if (index < segments.length - 1) boundaries.push(offset);
  }
  return boundaries;
}

/**
 * Micro-averaged boundary scores over all cases. Empty denominators count as
 * perfect (nothing to find, or nothing wrongly proposed); F1 is 0 when both
 * precision and recall are 0.
 */
export function boundaryScores(cases) {
  let truePositives = 0;
  let falsePositives = 0;
  let falseNegatives = 0;
  for (const { gold, predicted } of cases) {
    const expected = new Set(gold);
    const proposed = new Set(predicted);
    for (const boundary of proposed)
      if (expected.has(boundary)) truePositives += 1;
      else falsePositives += 1;
    for (const boundary of expected)
      if (!proposed.has(boundary)) falseNegatives += 1;
  }
  const ratio = (part, whole) => (whole === 0 ? 1 : part / whole);
  const precision = ratio(truePositives, truePositives + falsePositives);
  const recall = ratio(truePositives, truePositives + falseNegatives);
  const f1 =
    precision + recall === 0
      ? 0
      : (2 * precision * recall) / (precision + recall);
  const round = (value) => Math.round(value * 10_000) / 10_000;
  return {
    cases: cases.length,
    truePositives,
    falsePositives,
    falseNegatives,
    precision: round(precision),
    recall: round(recall),
    f1: round(f1),
  };
}

/**
 * Scores each evaluation set from its predictions and compares F1 with the
 * baseline's: a drop is a regression. `predictions[path]` holds, per case in
 * order, the predicted internal boundaries.
 */
export function scoreEvaluations({ evaluations, predictions, baseline }) {
  return evaluations.map((entry) => {
    const { path, feature, evaluator, sha256, data } = entry;
    const reference = entry.reference === true;
    const issues = metadataIssues(data);
    const predicted = predictions[evaluationKey(entry)];
    if (!Array.isArray(predicted) || predicted.length !== data.cases?.length)
      issues.push('Missing or incomplete predictions');
    const scores = boundaryScores(
      (data.cases ?? []).map((sample, index) => ({
        gold: segmentsToBoundaries(sample.segments ?? []),
        predicted: predicted?.[index] ?? [],
      })),
    );
    const previous =
      baseline?.find(
        (item) =>
          item.path === path && (item.evaluator ?? evaluator) === evaluator,
      ) ?? null;
    return {
      path,
      feature,
      evaluator,
      reference,
      sha256,
      profile: data.profile ?? null,
      license: data.license,
      sources: sourcesOf(data),
      reviewStatus: data.review_status,
      scores,
      baselineF1: previous?.scores?.f1 ?? null,
      // Only comparable when the gold data is unchanged.
      regressed:
        !reference &&
        previous !== null &&
        previous.sha256 === sha256 &&
        scores.f1 < previous.scores.f1,
      issues,
    };
  });
}

export const hash = (value) => createHash('sha256').update(value).digest('hex');
const nonempty = (value) =>
  typeof value === 'string' && value.trim().length > 0;
const sourcesOf = (data) =>
  data.sources ?? (nonempty(data.source) ? [data.source] : []);

function metadataIssues(data) {
  const issues = [];
  for (const key of ['license', 'derivation']) {
    if (!nonempty(data[key])) issues.push(`Missing ${key}`);
  }
  if (
    !Array.isArray(sourcesOf(data)) ||
    !sourcesOf(data).length ||
    !sourcesOf(data).every(nonempty)
  )
    issues.push('Missing sources');
  if (
    !['draft', 'source_verified', 'linguistically_reviewed'].includes(
      data.review_status,
    )
  )
    issues.push('Invalid review status');
  if (!Array.isArray(data.cases) || !data.cases.length)
    issues.push('Missing cases');
  const ids = new Set();
  for (const sample of data.cases ?? []) {
    if (!nonempty(sample.id) || ids.has(sample.id))
      issues.push(`Invalid/duplicate case ID: ${sample.id}`);
    if (!nonempty(sample.basis)) issues.push(`Missing basis: ${sample.id}`);
    ids.add(sample.id);
  }
  return issues;
}

export function compareCases(current, previous) {
  if (previous === null) return null;
  const old = new Map(previous.map((item) => [item.key, item]));
  const keys = new Set(current.map((item) => item.key));
  return {
    regressions: current
      .filter(
        (item) =>
          old.get(item.key)?.status === 'passed' && item.status !== 'passed',
      )
      .map((item) => item.key),
    changed: current
      .filter(
        (item) => old.has(item.key) && old.get(item.key).sha256 !== item.sha256,
      )
      .map((item) => item.key),
    removed: previous
      .filter((item) => !keys.has(item.key))
      .map((item) => item.key),
    added: current.filter((item) => !old.has(item.key)).map((item) => item.key),
  };
}

export function analyzeQuality({
  datasets,
  results,
  runnerPassed,
  baseline = null,
  inventoryIssues = [],
  evaluations = [],
}) {
  const suites = results.testResults ?? [];
  const cases = [];
  const reviewQueue = [];
  const summaries = datasets.map(
    ({ path, feature, testFile, suite, sha256, data }) => {
      const matches = suites.filter((result) =>
        result.name.replaceAll('\\', '/').endsWith(`/test/${testFile}`),
      );
      const assertions =
        matches.length === 1 ? matches[0].assertionResults : [];
      const issues = metadataIssues(data);
      if (matches.length !== 1)
        issues.push('Missing/duplicate test file results');
      const counts = { passed: 0, failed: 0, unverified: 0 };
      for (const sample of data.cases ?? []) {
        const matches = assertions.filter(
          (result) =>
            result.title === sample.id &&
            result.ancestorTitles.join(' ') === suite,
        );
        const status =
          matches.length !== 1
            ? 'unverified'
            : matches[0].status === 'passed'
              ? 'passed'
              : matches[0].status === 'failed'
                ? 'failed'
                : 'unverified';
        counts[status]++;
        const key = `${path}#${sample.id}`;
        cases.push({ key, status, sha256: hash(JSON.stringify(sample)) });
        if (data.review_status !== 'linguistically_reviewed') {
          reviewQueue.push({
            key,
            feature,
            reviewStatus: data.review_status,
            corpusSha256: sha256,
            license: data.license,
            sources: sourcesOf(data),
            caseSource: sample.source ?? null,
            case: sample,
          });
        }
      }
      return {
        path,
        feature,
        sha256,
        profile: data.profile ?? null,
        unicodeVersion: data.unicode_version ?? null,
        license: data.license,
        sources: sourcesOf(data),
        derivation: data.derivation,
        reviewStatus: data.review_status,
        counts,
        issues,
      };
    },
  );
  const totals = summaries.reduce(
    (sum, entry) => {
      for (const key of Object.keys(sum)) sum[key] += entry.counts[key];
      return sum;
    },
    { passed: 0, failed: 0, unverified: 0 },
  );
  const nonPassingTests = suites.flatMap((suite) =>
    (suite.assertionResults ?? [])
      .filter((item) => item.status !== 'passed')
      .map((item) => ({
        file: suite.name,
        title: item.fullName ?? item.title,
        status: item.status,
      })),
  );
  return {
    schemaVersion: 1,
    releaseApproved: false,
    automatedGatePassed:
      runnerPassed &&
      results.success === true &&
      datasets.length > 0 &&
      totals.passed > 0 &&
      totals.failed === 0 &&
      totals.unverified === 0 &&
      summaries.every((item) => !item.issues.length) &&
      evaluations.every(
        (item) => item.reference || (!item.issues.length && !item.regressed),
      ) &&
      !inventoryIssues.length &&
      !nonPassingTests.length,
    inventoryIssues,
    evaluations,
    totals,
    datasets: summaries,
    cases,
    nonPassingTests,
    comparison: compareCases(cases, baseline?.cases ?? null),
    reviewQueue,
  };
}

export function renderMarkdown(report) {
  const lines = [
    '# NLP regression and review report',
    '',
    `Revision: ${report.revision}; dirty: ${report.dirty}.`,
    '',
    `Automated gate: ${report.automatedGatePassed ? 'PASS' : 'FAIL'}. Release approved: NO.`,
    '',
    'Passing regression cases do not establish linguistic accuracy or release readiness.',
    '',
    '| Feature | Passed | Failed | Unverified | Review status |',
    '| --- | ---: | ---: | ---: | --- |',
    ...report.datasets.map(
      (item) =>
        `| ${item.feature} | ${item.counts.passed} | ${item.counts.failed} | ${item.counts.unverified} | ${item.reviewStatus} |`,
    ),
    '',
    `Independent-review queue: ${report.reviewQueue.length} cases (dataset-level status).`,
    '',
    '## Provenance declarations',
    '',
    ...report.datasets.flatMap((item) => [
      `- ${item.path}: ${item.license}`,
      `  - Sources: ${item.sources?.join(', ')}`,
      `  - Derivation: ${item.derivation}`,
      `  - SHA-256: ${item.sha256}`,
    ]),
    '',
    '## Evaluation sets',
    '',
    ...(report.evaluations?.length
      ? [
          'Held-out gold segmentations, scored by boundary precision, recall and F1 (code-point offsets). Scores describe agreement with this data only.',
          '',
          '| Evaluation | Cases | Precision | Recall | F1 | Baseline F1 | Review status |',
          '| --- | ---: | ---: | ---: | ---: | ---: | --- |',
          ...report.evaluations.map(
            (item) =>
              `| ${item.path} (${item.evaluator}${item.reference ? ', reference' : ''}) | ${item.scores.cases} | ${item.scores.precision} | ${item.scores.recall} | ${item.scores.f1} | ${item.baselineF1 ?? '—'}${item.regressed ? ' (regressed)' : ''} | ${item.reviewStatus} |`,
          ),
        ]
      : ['No evaluation sets are registered yet.']),
    '',
    '## Gate issues',
    '',
    ...report.inventoryIssues.map((issue) => `- ${issue}`),
    ...(report.evaluations ?? []).flatMap((item) => [
      ...item.issues.map((issue) => `- ${item.path}: ${issue}`),
      ...(item.regressed
        ? [
            `- ${item.path}: F1 fell from ${item.baselineF1} to ${item.scores.f1}`,
          ]
        : []),
    ]),
    ...report.datasets.flatMap((item) =>
      item.issues.map((issue) => `- ${item.path}: ${issue}`),
    ),
    ...report.cases
      .filter((item) => item.status !== 'passed')
      .map((item) => `- ${item.key}: ${item.status}`),
    ...report.nonPassingTests.map((item) => `- ${item.title}: ${item.status}`),
    '',
    '## Baseline comparison',
    '',
  ];
  if (report.comparison) {
    for (const [kind, keys] of Object.entries(report.comparison))
      lines.push(
        `- ${kind}: ${keys.length}`,
        ...keys.map((key) => `  - ${key}`),
      );
  } else
    lines.push(
      'No baseline supplied; no claim about newly introduced regressions.',
    );
  return `${lines.join('\n')}\n`;
}
