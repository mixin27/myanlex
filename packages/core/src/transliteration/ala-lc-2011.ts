import { MYANMAR_GREAT_SA } from '../burmese/code-points.js';
import { scanCodePoints } from '../unicode/code-points.js';
import {
  analyzeSyllable,
  MEDIAL_HA,
  MEDIAL_RA,
  MEDIAL_WA,
  MEDIAL_YA,
  vowelSignature,
  type SyllableUnit,
} from './syllable-structure.js';

const CONSONANT_ROOTS = new Map<number, string>([
  [0x1000, 'k'],
  [0x1001, 'kh'],
  [0x1002, 'g'],
  [0x1003, 'gh'],
  [0x1004, 'ṅ'],
  [0x1005, 'c'],
  [0x1006, 'ch'],
  [0x1007, 'j'],
  [0x1008, 'jh'],
  [0x1009, 'ñ'],
  [0x100a, 'ññ'],
  [0x100b, 'ṭ'],
  [0x100c, 'ṭh'],
  [0x100d, 'ḍ'],
  [0x100e, 'ḍh'],
  [0x100f, 'ṇ'],
  [0x1010, 't'],
  [0x1011, 'th'],
  [0x1012, 'd'],
  [0x1013, 'dh'],
  [0x1014, 'n'],
  [0x1015, 'p'],
  [0x1016, 'ph'],
  [0x1017, 'b'],
  [0x1018, 'bh'],
  [0x1019, 'm'],
  [0x101a, 'y'],
  [0x101b, 'r'],
  [0x101c, 'l'],
  [0x101d, 'v'],
  [0x101e, 's'],
  [0x101f, 'h'],
  [0x1020, 'ḷ'],
  [0x1021, 'ʼ'],
]);

const INDEPENDENT_VOWELS = new Map<number, string>([
  [0x1023, 'i'],
  [0x1024, 'ī'],
  [0x1025, 'u'],
  [0x1026, 'ū'],
  [0x1027, 'e'],
  [0x1029, 'o'],
  [0x102a, 'oʻ'],
]);

const MEDIALS = new Map<number, string>([
  [MEDIAL_YA, 'y'],
  [MEDIAL_RA, 'r'],
  [MEDIAL_WA, 'v'],
  [MEDIAL_HA, 'h'],
]);

const STANDALONE = new Map<number, string>([
  [0x1040, '0'],
  [0x1041, '1'],
  [0x1042, '2'],
  [0x1043, '3'],
  [0x1044, '4'],
  [0x1045, '5'],
  [0x1046, '6'],
  [0x1047, '7'],
  [0x1048, '8'],
  [0x1049, '9'],
  [0x104a, ','],
  [0x104b, '.'],
  [0x104c, 'n*'],
  [0x104d, 'r*'],
  [0x104e, 'l*'],
  [0x104f, 'e*'],
]);

const VOWELS = new Map<string, string>([
  ['', 'a'],
  ['aa', 'ā'],
  ['i', 'i'],
  ['ii', 'ī'],
  ['u', 'u'],
  ['uu', 'ū'],
  ['ai', 'ai'],
  ['e', 'e'],
  ['aa+e', 'o'],
  ['i+u', 'ui'],
]);

const TONES = { dot_below: 'ʹ', visarga: 'ʺ' } as const;

function renderUnit(unit: SyllableUnit): string | undefined {
  switch (unit.kind) {
    case 'kinzi':
      return 'ṅ';
    case 'independent_vowel':
      return INDEPENDENT_VOWELS.get(unit.codePoint);
    case 'standalone':
      return STANDALONE.get(unit.codePoint);
    case 'consonant': {
      const vowel = VOWELS.get(vowelSignature(unit.vowelSigns));
      if (vowel === undefined) return undefined;
      const root =
        unit.codePoint === MYANMAR_GREAT_SA
          ? 'ss'
          : CONSONANT_ROOTS.get(unit.codePoint)!;
      return (
        root +
        unit.medials.map((medial) => MEDIALS.get(medial)!).join('') +
        (unit.vowelSuppressed ? '' : vowel) +
        (unit.hasAnusvara ? 'ṃ' : '') +
        (unit.hasAsat ? 'ʻ' : '') +
        (unit.tone === undefined ? '' : TONES[unit.tone])
      );
    }
  }
}

/** Returns `undefined` when a syllable is outside the mechanical ALA-LC map. */
export function transliterateAlaLcSyllable(input: string): string | undefined {
  return transliterateAlaLcCodePoints(
    scanCodePoints(input).map(({ codePoint }) => codePoint),
  );
}

/** As transliterateAlaLcSyllable, for a syllable already scanned. */
export function transliterateAlaLcCodePoints(
  codePoints: readonly number[],
): string | undefined {
  const units = analyzeSyllable(codePoints);
  if (units === undefined) return undefined;
  let output = '';
  for (const unit of units) {
    const rendered = renderUnit(unit);
    if (rendered === undefined) return undefined;
    output += rendered;
  }
  return output;
}
