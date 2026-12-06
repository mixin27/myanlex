// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputEditor } from './input-editor';
import { executionRequest, runShortcut } from './workbench';
import { ResultView } from './result-view';
import { executeLocal } from '@myanlex/playground';
import { createMyanLexApplication } from '@myanlex/application';
import { segmentBurmeseWords } from '@myanlex/application/words';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('playground DOM and keyboard safety', () => {
  it('requires acknowledgement before disabling guarded conversion and renders hostile input as text', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const node = document.createElement('div');
    document.body.append(node);
    const root = createRoot(node);
    const setGuarded = vi.fn();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await act(async () =>
      root.render(
        <InputEditor
          operation="convert"
          text={'<img src=x onerror=alert(1)>က😀'}
          setText={vi.fn()}
          rows={[]}
          setRows={vi.fn()}
          from="unicode"
          to="zawgyi"
          setFrom={vi.fn()}
          setTo={vi.fn()}
          guarded={true}
          setGuarded={setGuarded}
        />,
      ),
    );
    expect(node.querySelector('img')).toBeNull();
    expect(node.querySelector('textarea')?.value).toContain('<img');
    const checkbox = node.querySelector<HTMLInputElement>(
      'input[type=checkbox]',
    )!;
    await act(async () => checkbox.click());
    expect(confirm).toHaveBeenCalledOnce();
    expect(setGuarded).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await act(async () => checkbox.click());
    expect(setGuarded).toHaveBeenCalledWith(false);
    expect(node.querySelector('select')).not.toBeNull();
    await act(async () => root.unmount());
  });
  it('lets transliteration choose its scheme', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const node = document.createElement('div');
    document.body.append(node);
    const root = createRoot(node);
    const setScheme = vi.fn();
    await act(async () =>
      root.render(
        <InputEditor
          operation="transliterate"
          text="ရန်ကုန်"
          setText={vi.fn()}
          rows={[]}
          setRows={vi.fn()}
          from="unicode"
          to="zawgyi"
          setFrom={vi.fn()}
          setTo={vi.fn()}
          guarded={true}
          setGuarded={vi.fn()}
          scheme="ala-lc-2011"
          setScheme={setScheme}
        />,
      ),
    );
    const select = node.querySelector('select')!;
    expect(Array.from(select.options).map((option) => option.value)).toEqual([
      'ala-lc-2011',
      'bgn-pcgn-1970',
    ]);
    await act(async () => {
      select.value = 'bgn-pcgn-1970';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(setScheme).toHaveBeenCalledWith('bgn-pcgn-1970');
    expect(
      executionRequest(
        'transliterate',
        'ရန်ကုန်',
        [],
        'unicode',
        'zawgyi',
        true,
        'bgn-pcgn-1970',
      ),
    ).toEqual({
      operation: 'transliterate',
      payload: { text: 'ရန်ကုန်', scheme: 'bgn-pcgn-1970' },
    });
    await act(async () => root.unmount());
  });
  it('edits a number or date value with its style', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const node = document.createElement('div');
    document.body.append(node);
    const root = createRoot(node);
    const setNumberStyle = vi.fn();
    const setDateStyle = vi.fn();
    const props = {
      text: '',
      setText: vi.fn(),
      rows: [],
      setRows: vi.fn(),
      from: 'unicode' as const,
      to: 'zawgyi' as const,
      setFrom: vi.fn(),
      setTo: vi.fn(),
      guarded: true,
      setGuarded: vi.fn(),
      setNumberStyle,
      setDateStyle,
    };
    await act(async () =>
      root.render(<InputEditor operation="format_number" {...props} />),
    );
    expect(node.querySelector('textarea')).toBeNull();
    expect(node.querySelector('input')).not.toBeNull();
    let select = node.querySelector('select')!;
    expect(Array.from(select.options).map((option) => option.value)).toEqual([
      'words',
      'digits',
    ]);
    await act(async () => {
      select.value = 'digits';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(setNumberStyle).toHaveBeenCalledWith('digits');
    await act(async () =>
      root.render(<InputEditor operation="format_date" {...props} />),
    );
    select = node.querySelector('select')!;
    expect(Array.from(select.options).map((option) => option.value)).toEqual([
      'full',
      'long',
      'medium',
      'short',
    ]);
    await act(async () => {
      select.value = 'short';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(setDateStyle).toHaveBeenCalledWith('short');
    const request = (operation: Parameters<typeof executionRequest>[0]) =>
      executionRequest(
        operation,
        '2026-12-04',
        [],
        'unicode',
        'zawgyi',
        true,
        'ala-lc-2011',
        'digits',
        'long',
      );
    expect(request('format_number')).toEqual({
      operation: 'format_number',
      payload: { value: '2026-12-04', style: 'digits' },
    });
    expect(request('format_date')).toEqual({
      operation: 'format_date',
      payload: { date: '2026-12-04', style: 'long' },
    });
    expect(request('parse_date')).toEqual({
      operation: 'parse_date',
      payload: { text: '2026-12-04' },
    });
    await act(async () => root.unmount());
  });
  it('preserves IME composition and supports both platform run shortcuts', () => {
    expect(
      runShortcut({
        key: 'Enter',
        ctrlKey: true,
        metaKey: false,
        isComposing: true,
      }),
    ).toBe(false);
    expect(
      runShortcut({
        key: 'Enter',
        ctrlKey: true,
        metaKey: false,
        isComposing: false,
      }),
    ).toBe(true);
    expect(
      runShortcut({
        key: 'Enter',
        ctrlKey: false,
        metaKey: true,
        isComposing: false,
      }),
    ).toBe(true);
    expect(
      runShortcut({
        key: 'Enter',
        ctrlKey: false,
        metaKey: false,
        isComposing: false,
      }),
    ).toBe(false);
  });
  it('labels stale results and prevents applying them without rendering markup', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const node = document.createElement('div');
    document.body.append(node);
    const root = createRoot(node);
    const run = executeLocal(
      createMyanLexApplication(),
      { operation: 'normalize', payload: { text: '<script>evil</script>😀' } },
      'test',
      () => 0,
    );
    await act(async () =>
      root.render(<ResultView run={run} stale={true} onApply={vi.fn()} />),
    );
    expect(node.querySelector('script')).toBeNull();
    expect(node.textContent).toContain('Stale result');
    const apply = Array.from(node.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Apply output'),
    )!;
    expect(apply.disabled).toBe(true);
    expect(node.querySelector('[role=tablist]')).not.toBeNull();
    const tabs = Array.from(node.querySelectorAll<HTMLElement>('[role=tab]'));
    await act(async () => {
      tabs[0]!.focus();
      tabs[0]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
      );
    });
    expect(document.activeElement?.textContent).toBe('JSON');
    expect(document.activeElement?.getAttribute('tabindex')).toBe('0');
    await act(async () => root.unmount());
  });
  it('shows number and date results without offering to apply them', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const node = document.createElement('div');
    document.body.append(node);
    const root = createRoot(node);
    const application = createMyanLexApplication();
    const render = async (request: Parameters<typeof executeLocal>[1]) => {
      const run = executeLocal(application, request, 'test', () => 0);
      await act(async () =>
        root.render(<ResultView run={run} stale={false} onApply={vi.fn()} />),
      );
      return Array.from(node.querySelectorAll('button')).some((button) =>
        button.textContent?.includes('Apply output'),
      );
    };
    expect(
      await render({
        operation: 'format_number',
        payload: { value: '12345', style: 'digits' },
      }),
    ).toBe(false);
    expect(node.textContent).toContain('burmese-numbers-v1');
    expect(
      await render({
        operation: 'format_date',
        payload: { date: '2026-12-04', style: 'full' },
      }),
    ).toBe(false);
    await render({ operation: 'parse_number', payload: { text: '၁၂,၃၄၅' } });
    expect(node.textContent).toContain('Number: 12345 (read as digits).');
    await render({ operation: 'parse_number', payload: { text: 'abc' } });
    expect(node.textContent).toContain('Not a number in a form');
    await render({ operation: 'parse_date', payload: { text: '4/12/26' } });
    expect(node.textContent).toContain(
      'Not a date in the full, long or medium',
    );
    await act(async () => root.unmount());
  });
  it('renders word segmentation rows with syllable counts and highlights a word span', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const node = document.createElement('div');
    document.body.append(node);
    const root = createRoot(node);
    const run = executeLocal(
      createMyanLexApplication({ wordSegmenter: segmentBurmeseWords }),
      { operation: 'segment', payload: { text: 'မြန်မာနိုင်ငံ <b>x</b>' } },
      'test',
      () => 0,
    );
    if (!run.result || !('words' in run.result))
      throw new Error('expected a word segmentation result');
    const words = run.result.words;
    await act(async () =>
      root.render(<ResultView run={run} stale={false} onApply={vi.fn()} />),
    );
    expect(node.querySelector('b')).toBeNull();
    expect(node.textContent).toContain('dictionary words');
    const rows = Array.from(
      node.querySelectorAll<HTMLButtonElement>('button[type=button]'),
    ).filter((button) => button.textContent?.includes('['));
    expect(rows).toHaveLength(words.length);
    const first = rows[0]!;
    expect(first.textContent).toContain(words[0]!.kind);
    expect(first.textContent).toMatch(/\d+ syllables?/);
    await act(async () => first.click());
    expect(node.querySelector('mark')?.textContent).toBe(words[0]!.text);
    await act(async () => root.unmount());
  });
  it('sets search key options and validates only stated Zawgyi', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const node = document.createElement('div');
    document.body.append(node);
    const root = createRoot(node);
    const setSearchUnit = vi.fn();
    const setRomanize = vi.fn();
    const props = {
      text: 'ရန်ကုန်',
      setText: vi.fn(),
      rows: [],
      setRows: vi.fn(),
      to: 'zawgyi' as const,
      setFrom: vi.fn(),
      setTo: vi.fn(),
      guarded: true,
      setGuarded: vi.fn(),
      setSearchUnit,
      setRomanize,
    };
    await act(async () =>
      root.render(
        <InputEditor operation="search_key" from="unicode" {...props} />,
      ),
    );
    expect(node.querySelectorAll('input[type=checkbox]')).toHaveLength(1);
    const unit = node.querySelectorAll('select')[1]!;
    await act(async () => {
      unit.value = 'word';
      unit.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(setSearchUnit).toHaveBeenCalledWith('word');
    await act(async () =>
      node.querySelector<HTMLInputElement>('input[type=checkbox]')!.click(),
    );
    expect(setRomanize).toHaveBeenCalledWith(true);
    await act(async () =>
      root.render(
        <InputEditor operation="search_key" from="zawgyi" {...props} />,
      ),
    );
    expect(node.querySelectorAll('input[type=checkbox]')).toHaveLength(2);
    const request = (from: 'unicode' | 'zawgyi') =>
      executionRequest(
        'search_key',
        'ရန်ကုန်',
        [],
        from,
        'zawgyi',
        false,
        'ala-lc-2011',
        'words',
        'full',
        { unit: 'word', romanize: true },
      );
    expect(request('unicode')).toEqual({
      operation: 'search_key',
      payload: {
        text: 'ရန်ကုန်',
        from: 'unicode',
        unit: 'word',
        romanize: true,
      },
    });
    expect(request('zawgyi').payload).toMatchObject({
      from: 'zawgyi',
      validateSource: false,
    });
    await act(async () => root.unmount());
  });
  it('shows search keys and highlights a term in the converted text', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const node = document.createElement('div');
    document.body.append(node);
    const root = createRoot(node);
    const run = executeLocal(
      createMyanLexApplication({ wordSegmenter: segmentBurmeseWords }),
      {
        operation: 'search_key',
        payload: {
          text: 'ျမန္မာ <b>x</b>',
          from: 'zawgyi',
          unit: 'word',
          romanize: true,
        },
      },
      'test',
      () => 0,
    );
    if (!run.result || !('terms' in run.result))
      throw new Error('expected a search key result');
    const terms = run.result.terms;
    await act(async () =>
      root.render(<ResultView run={run} stale={false} onApply={vi.fn()} />),
    );
    expect(node.querySelector('b')).toBeNull();
    expect(node.textContent).toContain('converted from Zawgyi');
    expect(node.textContent).toContain('Romanized key');
    expect(node.textContent).toContain('myanma');
    const rows = Array.from(
      node.querySelectorAll<HTMLButtonElement>('button[type=button]'),
    ).filter((button) => button.textContent?.includes('['));
    expect(rows).toHaveLength(terms.length);
    await act(async () => rows[0]!.click());
    expect(node.querySelector('mark')?.textContent).toBe('မြန်မာ');
    await act(async () => root.unmount());
  });
});
