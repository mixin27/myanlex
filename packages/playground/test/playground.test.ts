import { describe, expect, it } from 'vitest';
import { createMyanLexApplication } from '@myanlex/application';
import { segmentBurmeseWords } from '@myanlex/application/words';
import { spawnSync } from 'node:child_process';
import {
  compareText,
  codePointToUtf16,
  dispatch,
  executeLocal,
  executionSchema,
  operations,
  reproduction,
  runSchema,
  snippet,
  visibleText,
} from '../src/index.js';
import type { ExecutionRequest } from '../src/index.js';

const app = createMyanLexApplication({ wordSegmenter: segmentBurmeseWords });
const requests: ExecutionRequest[] = [
  ...(
    ['detect', 'normalize', 'syllabify', 'orthography', 'tokenize'] as const
  ).map((operation) => ({ operation, payload: { text: 'က😀' } })),
  {
    operation: 'convert',
    payload: {
      text: 'က',
      from: 'unicode',
      to: 'zawgyi',
      validateSource: false,
    },
  },
  {
    operation: 'transliterate',
    payload: { text: 'က😀', scheme: 'ala-lc-2011' },
  },
  { operation: 'segment', payload: { text: 'မြန်မာစာ 😀' } },
  {
    operation: 'batch_syllabify',
    payload: { items: [{ id: 'one', text: 'က😀' }] },
  },
  {
    operation: 'batch_transliterate',
    payload: { items: [{ id: 'one', text: 'က😀' }], scheme: 'ala-lc-2011' },
  },
  {
    operation: 'transliterate',
    payload: { text: 'ရန်ကုန် 😀', scheme: 'bgn-pcgn-1970' },
  },
  { operation: 'format_number', payload: { value: '-1234.5', style: 'words' } },
  { operation: 'parse_number', payload: { text: '၁၂,၃၄၅' } },
  { operation: 'format_date', payload: { date: '2026-12-04', style: 'full' } },
  { operation: 'parse_date', payload: { text: '၂၀၂၆ ဒီဇင်ဘာ ၄ 😀' } },
  {
    operation: 'search_key',
    payload: {
      text: '၀န်ကြီး Café 😀',
      from: 'unicode',
      unit: 'syllable',
      romanize: false,
    },
  },
  {
    operation: 'search_key',
    payload: {
      text: 'ျမန္မာ',
      from: 'zawgyi',
      unit: 'word',
      romanize: true,
      validateSource: false,
    },
  },
];
describe('playground contract', () => {
  it('rejects extra fields that could change result-view discrimination', () => {
    const run = executeLocal(app, requests[1], 'test', () => 0);
    expect(
      runSchema.safeParse({
        ...run,
        result: { ...run.result, results: null },
      }).success,
    ).toBe(false);
    const syllables = executeLocal(
      app,
      { operation: 'syllabify', payload: { text: 'က' } },
      'test',
      () => 0,
    );
    expect(
      runSchema.safeParse({
        ...syllables,
        result: {
          ...syllables.result,
          segments: [
            {
              start: 0,
              end: 1,
              text: 'က',
              kind: 'syllable',
              zawgyiProbability: {},
            },
          ],
        },
      }).success,
    ).toBe(false);
  });
  it('round-trips hostile snippet input through shell and Python parsers', () => {
    const text = `"'\\\nက😀<script>$((1+1))`;
    const request = { operation: 'normalize', payload: { text } } as const;
    const shell = spawnSync(
      'bash',
      [
        '-c',
        'curl() { while [ "$#" -gt 0 ]; do if [ "$1" = "--data" ]; then printf "%s" "$2"; return; fi; shift; done; }; ' +
          snippet(request, 'curl'),
      ],
      { encoding: 'utf8' },
    );
    expect(shell.status).toBe(0);
    expect(JSON.parse(shell.stdout)).toEqual({ text });
    for (const language of ['python', 'python_async'] as const) {
      const python = spawnSync(
        'python3',
        [
          '-c',
          'import ast,json,sys; tree=ast.parse(sys.stdin.read()); values=[ast.literal_eval(k.value) for n in ast.walk(tree) if isinstance(n, ast.Call) for k in n.keywords if k.arg == "text"]; print(json.dumps(values))',
        ],
        { input: snippet(request, language), encoding: 'utf8' },
      );
      expect(python.status).toBe(0);
      expect(JSON.parse(python.stdout)).toEqual([text]);
    }
    expect(snippet(request, 'dart')).toContain('\\$');
  });
  it.each(requests)(
    'uses the application unchanged for $operation',
    (request) => {
      const run = executeLocal(app, request, 'test-revision', () => 1);
      expect(run.result).toEqual(dispatch(app, request));
      expect(runSchema.safeParse(run).success).toBe(true);
      expect(run).not.toHaveProperty('httpStatus');
      expect(run).not.toHaveProperty('requestId');
    },
  );
  it('covers the complete closed catalog', () => {
    expect(
      [...new Set(requests.map((request) => request.operation))].sort(),
    ).toEqual(Object.keys(operations).sort());
    expect(
      executionSchema.safeParse({
        operation: 'fetch',
        payload: { url: 'https://example.com' },
      }).success,
    ).toBe(false);
    expect(
      executionSchema.safeParse({
        operation: 'batch_syllabify',
        payload: {
          items: [
            { id: 'x', text: '' },
            { id: 'x', text: '' },
          ],
        },
      }).success,
    ).toBe(false);
  });
  it('keeps errors structured and rejects forged local HTTP metadata', () => {
    expect(
      executeLocal(
        app,
        {
          operation: 'convert',
          payload: {
            text: 'က',
            from: 'unicode',
            to: 'zawgyi',
            validateSource: true,
          },
        },
        'test',
        () => 0,
      ).error,
    ).toBeDefined();
    const run = executeLocal(
      app,
      { operation: 'normalize', payload: { text: '\uD800' } },
      'test',
      () => 0,
    );
    expect(run.error).toBeDefined();
    expect(runSchema.safeParse(run).success).toBe(true);
    expect(runSchema.safeParse({ ...run, httpStatus: 200 }).success).toBe(
      false,
    );
    expect(runSchema.safeParse({ ...run, result: {} }).success).toBe(false);
  });
  it('enforces existing text and batch limits without hiding item failures', () => {
    expect(
      executeLocal(
        app,
        { operation: 'normalize', payload: { text: 'a'.repeat(100_001) } },
        'test',
        () => 0,
      ).error,
    ).toBeDefined();
    const run = executeLocal(
      app,
      {
        operation: 'batch_syllabify',
        payload: {
          items: [
            { id: 'good', text: 'က' },
            { id: 'bad', text: '\uD800' },
          ],
        },
      },
      'test',
      () => 0,
    );
    expect(run.result).toMatchObject({
      results: [{ success: true }, { success: false }],
    });
  });
  it('converts code-point offsets and bounds comparison', () => {
    expect(codePointToUtf16('က😀x', 2)).toBe(3);
    expect(compareText('က😀x', 'က😀y')).toEqual({
      limited: false,
      prefix: 'က😀',
      removed: 'x',
      added: 'y',
      suffix: '',
    });
    expect(compareText('a'.repeat(20_001), '')).toMatchObject({
      limited: true,
    });
    expect(visibleText('\u202E<script>\n')).toBe('\\u{202E}<script>\\u{A}');
  });
  it('segments words through the injected segmenter and fails closed without it', () => {
    const run = executeLocal(
      app,
      { operation: 'segment', payload: { text: 'မြန်မာစာ 😀' } },
      'test',
      () => 0,
    );
    expect(run.profiles).toEqual(['burmese-words-myword-v1']);
    expect(runSchema.safeParse(run).success).toBe(true);
    expect(
      executeLocal(
        createMyanLexApplication(),
        { operation: 'segment', payload: { text: 'မြန်မာ' } },
        'test',
        () => 0,
      ).error,
    ).toEqual({
      code: 'local_failure',
      message: 'Local processing failed. Retry explicitly.',
    });
  });
  it('generates segment calls for every SDK', () => {
    const request = {
      operation: 'segment',
      payload: { text: 'မြန်မာ' },
    } as const;
    expect(snippet(request, 'curl')).toContain('$MYANLEX_API_URL/segment"');
    expect(snippet(request, 'typescript')).toContain('client.segment({');
    expect(snippet(request, 'python')).toContain('client.segment(text=');
    expect(snippet(request, 'python_async')).toContain(
      'await client.segment(text=',
    );
    expect(snippet(request, 'dart')).toContain('client.segment(text: ');
  });
  it('refuses invalid number values and dates before running', () => {
    for (const request of [
      {
        operation: 'format_number',
        payload: { value: '1.50', style: 'words' },
      },
      { operation: 'format_number', payload: { value: '1', style: 'roman' } },
      {
        operation: 'format_date',
        payload: { date: '2026-02-30', style: 'full' },
      },
    ])
      expect(executionSchema.safeParse(request).success).toBe(false);
  });
  it('writes number and date calls for every SDK', () => {
    const request = {
      operation: 'format_number',
      payload: { value: '15', style: 'words' },
    } as const;
    expect(snippet(request, 'curl')).toContain(
      '$MYANLEX_API_URL/numbers/format"',
    );
    expect(snippet(request, 'typescript')).toContain('client.formatNumber({');
    expect(snippet(request, 'python')).toContain(
      'client.format_number(value="15", style="words")',
    );
    expect(snippet(request, 'dart')).toContain(
      'client.formatNumber(value: "15", style: "words")',
    );
    expect(
      snippet(
        { operation: 'parse_date', payload: { text: 'x' } },
        'python_async',
      ),
    ).toContain('await client.parse_date(text="x")');
  });
  it('writes search key calls for every SDK', () => {
    const request = {
      operation: 'search_key',
      payload: {
        text: 'ရန်ကုန်',
        from: 'unicode',
        unit: 'word',
        romanize: true,
      },
    } as const;
    expect(snippet(request, 'curl')).toContain('$MYANLEX_API_URL/search-keys"');
    expect(snippet(request, 'typescript')).toContain('client.searchKey({');
    expect(snippet(request, 'python')).toContain(
      'client.search_key(text="ရန်ကုန်", from_encoding="unicode", unit="word", romanize=True)',
    );
    expect(snippet(request, 'dart')).toContain(
      'client.searchKey(text: "ရန်ကုန်", from: "unicode", unit: "word", romanize: true)',
    );
    expect(executeLocal(app, request, 'test', () => 0).result).toMatchObject({
      key: 'ရန်ကုန်',
      romanized: 'yangon',
    });
  });
  it('refuses unknown search key units before running', () => {
    expect(
      executionSchema.safeParse({
        operation: 'search_key',
        payload: {
          text: 'က',
          from: 'unicode',
          unit: 'phrase',
          romanize: false,
        },
      }).success,
    ).toBe(false);
  });
  it('keeps number and date values out of text-free exports', () => {
    const run = executeLocal(
      app,
      {
        operation: 'format_date',
        payload: { date: '2026-12-04', style: 'long' },
      },
      'test',
      () => 0,
    );
    const exported = JSON.stringify(reproduction(run, false));
    expect(exported).not.toContain('2026');
    expect(exported).toContain('"style":"long"');
  });
  it('exports text only after explicit selection', () => {
    const run = executeLocal(app, requests[0], 'test', () => 0);
    expect(JSON.stringify(reproduction(run, false))).not.toContain('က');
    expect(JSON.stringify(reproduction(run, true))).toContain('က');
  });
  it.each(requests)(
    'generates all public SDK examples for $operation without credentials',
    (request) => {
      for (const language of [
        'curl',
        'typescript',
        'python',
        'python_async',
        'dart',
      ] as const) {
        const code = snippet(request, language);
        expect(code.length).toBeGreaterThan(30);
        expect(code).not.toContain('/platform/');
      }
    },
  );
});
