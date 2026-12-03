import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  analyzeQuality,
  boundaryScores,
  evaluationKey,
  compareCases,
  renderMarkdown,
  scoreEvaluations,
  segmentsToBoundaries,
  spansToBoundaries,
} from './nlp-quality-lib.mjs';

const dataset = {
  path: 'corpus/example/v1.json',
  testFile: 'example.test.ts',
  suite: 'example',
  sha256: 'dataset-hash',
  data: {
    license: 'MIT',
    sources: ['project-authored'],
    derivation: 'Original regression example.',
    review_status: 'source_verified',
    cases: [{ id: 'one', input: '', expected: '', basis: 'Empty input.' }],
  },
};
const assertion = {
  title: 'one',
  ancestorTitles: ['example'],
  status: 'passed',
};
function analyze(assertions = [assertion], overrides = {}) {
  return analyzeQuality({
    datasets: [dataset],
    results: {
      success: true,
      testResults: [
        { name: '/repo/test/example.test.ts', assertionResults: assertions },
      ],
    },
    runnerPassed: true,
    ...overrides,
  });
}

test('passing regressions do not imply independent review or release approval', () => {
  const report = analyze();
  assert.equal(report.automatedGatePassed, true);
  assert.deepEqual(report.totals, { passed: 1, failed: 0, unverified: 0 });
  assert.equal(report.reviewQueue.length, 1);
  assert.equal(report.releaseApproved, false);
  assert.equal(report.datasets[0].license, 'MIT');
});

test('failed, skipped, absent and duplicate assertions cannot count as passed', () => {
  for (const assertions of [
    [{ ...assertion, status: 'failed' }],
    [{ ...assertion, status: 'pending' }],
    [],
    [assertion, assertion],
    [{ ...assertion, ancestorTitles: ['another suite'] }],
  ]) {
    const report = analyze(assertions);
    assert.equal(report.automatedGatePassed, false);
    assert.equal(report.totals.passed, 0);
  }
});

test('extra invariant failures and a crashed runner fail the automated gate', () => {
  assert.equal(
    analyze([assertion, { ...assertion, title: 'invariant', status: 'failed' }])
      .automatedGatePassed,
    false,
  );
  assert.equal(
    analyze([assertion], { runnerPassed: false }).automatedGatePassed,
    false,
  );
  assert.equal(
    analyze([assertion], { results: {} }).automatedGatePassed,
    false,
  );
});

test('missing provenance, invalid review status and duplicate IDs fail metadata checks', () => {
  for (const patch of [
    { license: '' },
    { sources: [] },
    { derivation: '' },
    { review_status: 'approved-by-tests' },
    { cases: [...dataset.data.cases, ...dataset.data.cases] },
    { cases: [{ id: 'one', basis: '' }] },
  ]) {
    assert.equal(
      analyze([assertion], {
        datasets: [{ ...dataset, data: { ...dataset.data, ...patch } }],
      }).automatedGatePassed,
      false,
    );
  }
});

test('comparison reports regressions, modified expectations and removed cases', () => {
  const previous = [
    { key: 'a', status: 'passed', sha256: 'old' },
    { key: 'b', status: 'passed', sha256: 'same' },
  ];
  const current = [{ key: 'a', status: 'failed', sha256: 'new' }];
  assert.deepEqual(compareCases(current, previous), {
    regressions: ['a'],
    changed: ['a'],
    removed: ['b'],
    added: [],
  });
  assert.equal(compareCases(current, null), null);
});

test('supports the classification schema singular source field', () => {
  const data = { ...dataset.data, source: 'https://example.org/source' };
  delete data.sources;
  const report = analyze([assertion], { datasets: [{ ...dataset, data }] });
  assert.equal(report.automatedGatePassed, true);
  assert.deepEqual(report.datasets[0].sources, [data.source]);
});

test('unregistered corpus files and a missing inventory fail the gate', () => {
  assert.equal(
    analyze([assertion], {
      inventoryIssues: ['Unregistered corpus: example.json'],
    }).automatedGatePassed,
    false,
  );
  assert.equal(
    analyze([assertion], { datasets: [] }).automatedGatePassed,
    false,
  );
});

test('boundaries count code points and leave out the text edges', () => {
  // Myanmar and emoji are one code point each, whatever their UTF-16 length.
  assert.deepEqual(segmentsToBoundaries(['မြန်မာ', 'နိုင်ငံ', '😀']), [6, 13]);
  assert.deepEqual(segmentsToBoundaries(['one']), []);
  assert.deepEqual(segmentsToBoundaries([]), []);
  assert.deepEqual(
    spansToBoundaries([
      { start: 0, end: 6 },
      { start: 6, end: 13 },
      { start: 13, end: 14 },
    ]),
    [6, 13],
  );
  assert.deepEqual(spansToBoundaries([]), []);
});

test('boundary precision, recall and F1 are micro-averaged over cases', () => {
  const scores = boundaryScores([
    { gold: [2, 4], predicted: [2, 3] }, // one right, one wrong, one missed
    { gold: [1], predicted: [1] }, // right
    { gold: [], predicted: [] }, // nothing to find
  ]);
  assert.deepEqual(scores, {
    cases: 3,
    truePositives: 2,
    falsePositives: 1,
    falseNegatives: 1,
    precision: 0.6667,
    recall: 0.6667,
    f1: 0.6667,
  });
  assert.equal(boundaryScores([{ gold: [], predicted: [] }]).f1, 1);
  assert.equal(boundaryScores([{ gold: [3], predicted: [1] }]).f1, 0);
  // Proposing nothing finds nothing: perfect precision, no recall.
  assert.deepEqual(
    (({ precision, recall, f1 }) => ({ precision, recall, f1 }))(
      boundaryScores([{ gold: [3], predicted: [] }]),
    ),
    { precision: 1, recall: 0, f1: 0 },
  );
});

const evaluationSet = {
  path: 'corpus/evaluation/words-v1.json',
  feature: 'word-segmentation',
  evaluator: 'segmentWords',
  sha256: 'gold-v1',
  data: {
    profile: 'example-words-v1',
    license: 'MIT',
    sources: ['project-authored'],
    derivation: 'Held-out example.',
    review_status: 'source_verified',
    cases: [
      { id: 'a', text: 'abcd', segments: ['ab', 'cd'], basis: 'Example.' },
      { id: 'b', text: 'xy', segments: ['x', 'y'], basis: 'Example.' },
    ],
  },
};

const key = 'corpus/evaluation/words-v1.json#segmentWords';

test('evaluation sets are scored, and an F1 drop on unchanged gold data regresses', () => {
  const [perfect] = scoreEvaluations({
    evaluations: [evaluationSet],
    predictions: { [key]: [[2], [1]] },
    baseline: null,
  });
  assert.equal(perfect.scores.f1, 1);
  assert.equal(perfect.regressed, false);
  assert.deepEqual(perfect.issues, []);

  const [worse] = scoreEvaluations({
    evaluations: [evaluationSet],
    predictions: { [key]: [[2], []] },
    baseline: [perfect],
  });
  assert.equal(worse.baselineF1, 1);
  assert.equal(worse.regressed, true);
  // Changed gold data is not comparable with the old score.
  const [changed] = scoreEvaluations({
    evaluations: [{ ...evaluationSet, sha256: 'gold-v2' }],
    predictions: { [key]: [[2], []] },
    baseline: [perfect],
  });
  assert.equal(changed.regressed, false);

  const [missing] = scoreEvaluations({
    evaluations: [evaluationSet],
    predictions: {},
    baseline: null,
  });
  assert.deepEqual(missing.issues, ['Missing or incomplete predictions']);
});

test('an evaluation regression or problem fails the gate and shows in the report', () => {
  const [worse] = scoreEvaluations({
    evaluations: [evaluationSet],
    predictions: { [key]: [[2], []] },
    baseline: [
      {
        path: evaluationSet.path,
        sha256: 'gold-v1',
        scores: { f1: 1 },
      },
    ],
  });
  const report = analyze([assertion], { evaluations: [worse] });
  assert.equal(report.automatedGatePassed, false);
  const markdown = renderMarkdown({ ...report, revision: 'abc', dirty: false });
  assert.match(markdown, /## Evaluation sets/);
  assert.match(
    markdown,
    /words-v1\.json \(segmentWords\) \| 2 \| 1 \| 0\.5 \| 0\.6667 \| 1 \(regressed\)/,
  );
  assert.match(markdown, /F1 fell from 1 to 0\.6667/);
  assert.equal(analyze().automatedGatePassed, true);
  assert.match(
    renderMarkdown({ ...analyze(), revision: 'abc', dirty: false }),
    /No evaluation sets are registered yet\./,
  );
});

test('reference evaluators are reported but never regress or fail the gate', () => {
  const reference = { ...evaluationSet, evaluator: 'icu', reference: true };
  assert.equal(evaluationKey(reference), 'corpus/evaluation/words-v1.json#icu');
  const [scored] = scoreEvaluations({
    evaluations: [reference],
    predictions: { [evaluationKey(reference)]: [[], []] },
    baseline: [
      {
        path: reference.path,
        evaluator: 'icu',
        sha256: 'gold-v1',
        scores: { f1: 1 },
      },
    ],
  });
  assert.equal(scored.reference, true);
  assert.equal(scored.regressed, false);
  assert.equal(
    analyze([assertion], { evaluations: [scored] }).automatedGatePassed,
    true,
  );
});
