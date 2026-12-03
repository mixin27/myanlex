import type {
  MyanmarEncodingConversionOptions,
  MyanmarEncodingConversionResult,
} from '@myanlex/types';

import {
  getAllRulesU2Z,
  getAllRulesZ2U,
  type TransliterationRule,
} from './google-zawgyi-rules.js';

export const ENCODING_CONVERSION_PROFILE = 'cldr-zawgyi-v1' as const;

/**
 * A rule compiled for matching in place. The upstream patterns are anchored
 * with `^` against the unconverted remainder; a sticky (`y`) copy matched at
 * the current index finds exactly the same matches without re-slicing and
 * re-flattening the remainder after every replacement, which made conversion
 * quadratic in the input length.
 */
interface CompiledRule {
  readonly pattern: RegExp;
  readonly replacement: string;
  readonly matchOnStart: boolean;
  readonly revisit: boolean;
}

/** `$1`…`$9`: the only replacement tokens the upstream rules use. */
const GROUP_REFERENCE = /\$([1-9])/g;
const OTHER_DOLLAR = /\$(?![1-9])/;

function compile(rule: TransliterationRule): CompiledRule {
  const source = rule.p.source;
  if (!source.startsWith('^') || rule.p.flags !== '')
    throw new Error(`Unexpected conversion rule: /${source}/${rule.p.flags}`);
  if (OTHER_DOLLAR.test(rule.s))
    throw new Error(
      `Unexpected replacement token in ${JSON.stringify(rule.s)}`,
    );
  return {
    pattern: new RegExp(source.slice(1), 'y'),
    replacement: rule.s,
    matchOnStart: rule.matchOnStart === true,
    revisit: rule.revisit !== undefined,
  };
}

interface CompiledPhase {
  readonly rules: readonly CompiledRule[];
  /**
   * Finds the next position where any rule could match. Most positions match
   * none, and the text between is copied unchanged in one step. Start-only
   * rules are included, which only makes the search more permissive.
   */
  readonly next: RegExp;
}

const compilePhases = (
  phases: readonly (readonly TransliterationRule[])[],
): readonly CompiledPhase[] =>
  phases.map((rules) => {
    const compiled = rules.map(compile);
    return {
      rules: compiled,
      next: new RegExp(
        compiled.map((rule) => `(?:${rule.pattern.source})`).join('|'),
        'g',
      ),
    };
  });

const ZAWGYI_TO_UNICODE_RULES = compilePhases(getAllRulesZ2U());
const UNICODE_TO_ZAWGYI_RULES = compilePhases(getAllRulesU2Z());

/** Substitutes `$n` as String.prototype.replace does for these rules. */
function expand(replacement: string, match: RegExpExecArray): string {
  return replacement.replace(GROUP_REFERENCE, (token, group: string) => {
    const index = Number(group);
    return index < match.length ? (match[index] ?? '') : token;
  });
}

/**
 * Applies one phase the way the upstream ICU-style engine does: at each
 * position every rule is tried in order against the remainder. A match is
 * replaced and, unless the rule revisits, its output is emitted and matching
 * continues after it. A position no rule matched emits one UTF-16 unit.
 */
function runPhase(phase: CompiledPhase, input: string): string {
  const { rules, next } = phase;
  const output: string[] = [];
  let text = input;
  let position = 0;
  let atStart = true;

  while (position < text.length) {
    // Positions where no rule can match are emitted unchanged.
    next.lastIndex = position;
    const candidate = next.exec(text);
    const skipTo = candidate === null ? text.length : candidate.index;
    if (skipTo > position) {
      output.push(text.slice(position, skipTo));
      position = skipTo;
      atStart = false;
      if (position >= text.length) break;
    }

    let matched = false;

    for (const rule of rules) {
      if (rule.matchOnStart && !atStart) continue;
      rule.pattern.lastIndex = position;
      const match = rule.pattern.exec(text);
      if (match === null) continue;

      matched = true;
      const replacement = expand(rule.replacement, match);
      if (rule.revisit) {
        // Later rules match the replacement again. Only a start-of-text rule
        // revisits, so the text is rebuilt at most once per phase.
        text = replacement + text.slice(position + match[0].length);
        position = 0;
      } else {
        output.push(replacement);
        position += match[0].length;
      }
    }

    if (!matched) {
      output.push(text[position]!);
      position += 1;
    }

    atStart = false;
  }

  return output.join('');
}

function runAllPhases(phases: readonly CompiledPhase[], input: string): string {
  return phases.reduce((output, rules) => runPhase(rules, output), input);
}

/**
 * Converts a complete string between explicitly declared Unicode and Zawgyi
 * encodings. Detection is deliberately not performed by this function.
 */
export function convertMyanmarEncoding(
  input: string,
  options: MyanmarEncodingConversionOptions,
): MyanmarEncodingConversionResult {
  let output = input;

  if (options.from !== options.to) {
    output = runAllPhases(
      options.from === 'zawgyi'
        ? ZAWGYI_TO_UNICODE_RULES
        : UNICODE_TO_ZAWGYI_RULES,
      input,
    );
  }

  return {
    input,
    output,
    from: options.from,
    to: options.to,
    changed: output !== input,
    profile: ENCODING_CONVERSION_PROFILE,
  };
}
