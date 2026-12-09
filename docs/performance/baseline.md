# Performance baseline

This baseline measures every language operation through the
framework-independent application service, and Burmese syllabification through
Fastify's in-memory HTTP injection path, at the payload sizes in the initial
project plan, without relying on network timing.

## Reference run

- Date: 2026-12-03
- Platform: Apple Silicon arm64, Darwin 27.2.0
- Runtime: Node.js 24.21.0
- Command: `pnpm benchmark`. The `HTTP /` rows came from the in-process API
  benchmark that existed before the platform moved to its own repository; the
  public benchmark now measures only the application layer.
- "100 KiB" is UTF-8 bytes of Burmese text (about 34,000 code points); Zawgyi
  conversion uses Zawgyi text of the same size.

| Case                                                          | Iterations |       p50 |       p95 |       p99 | Requests/s |      CPU | Heap delta | Peak RSS delta |
| ------------------------------------------------------------- | ---------: | --------: | --------: | --------: | ---------: | -------: | ---------: | -------------: |
| application / syllabify / 100 characters                      |        500 |   0.009ms |   0.019ms |   0.031ms |    86950.9 |   17.6ms |  14.03 MiB |       0.27 MiB |
| application / syllabify / 1 KiB                               |        200 |   0.046ms |   0.063ms |   0.086ms |    20166.7 |   25.0ms |  22.60 MiB |       0.02 MiB |
| application / syllabify / 10 KiB                              |         50 |   0.247ms |   0.447ms |   0.611ms |     3431.7 |   25.8ms |  10.32 MiB |       0.28 MiB |
| application / syllabify / 100 KiB                             |         10 |   2.623ms |   3.672ms |   3.672ms |      353.8 |   35.9ms |   7.08 MiB |      39.00 MiB |
| application / detect / 100 characters                         |        500 |   0.007ms |   0.013ms |   0.023ms |    93516.9 |   16.4ms |   9.20 MiB |       0.03 MiB |
| application / detect / 100 KiB                                |         10 |   2.537ms |   3.011ms |   3.011ms |      378.5 |   51.0ms |  60.71 MiB |      28.73 MiB |
| application / normalize / 100 characters                      |        500 |   0.002ms |   0.002ms |   0.002ms |   313021.8 |    3.6ms |   1.91 MiB |       0.00 MiB |
| application / normalize / 100 KiB                             |         10 |   0.598ms |   0.662ms |   0.662ms |     1623.7 |   12.8ms |  10.42 MiB |       2.66 MiB |
| application / convert Unicode→Zawgyi / 100 characters         |        500 |   0.070ms |   0.077ms |   0.255ms |    13261.5 |   47.5ms |  29.92 MiB |       0.02 MiB |
| application / convert Unicode→Zawgyi / 100 KiB                |         10 |  24.613ms |  25.950ms |  25.950ms |       40.4 |  254.5ms |  66.47 MiB |       3.03 MiB |
| application / convert Zawgyi→Unicode / 100 characters         |        500 |   0.063ms |   0.068ms |   0.072ms |    15340.1 |   40.5ms |  28.85 MiB |       0.00 MiB |
| application / convert Zawgyi→Unicode / 100 KiB                |         10 |  20.892ms |  21.772ms |  21.772ms |       47.2 |  218.8ms |  66.74 MiB |       3.97 MiB |
| application / validate / 100 characters                       |        500 |   0.011ms |   0.016ms |   0.026ms |    76559.4 |   19.0ms |  23.42 MiB |       0.05 MiB |
| application / validate / 100 KiB                              |         10 |   3.467ms |   5.676ms |   5.676ms |      263.5 |   49.9ms |  30.78 MiB |       4.44 MiB |
| application / transliterate / 100 characters                  |        500 |   0.029ms |   0.082ms |   0.099ms |    28062.6 |   50.4ms |  49.46 MiB |       1.34 MiB |
| application / transliterate / 100 KiB                         |         10 |   7.669ms |   9.272ms |   9.272ms |      124.7 |  101.4ms |  25.77 MiB |       3.08 MiB |
| application / transliterate bgn-pcgn / 100 characters         |        500 |   0.031ms |   0.054ms |   0.081ms |    27760.7 |   52.9ms |  56.34 MiB |       1.16 MiB |
| application / transliterate bgn-pcgn / 100 KiB                |         10 |   8.558ms |  10.644ms |  10.644ms |      109.0 |  127.7ms |  74.42 MiB |       3.33 MiB |
| application / tokenize / 100 characters                       |        500 |   0.015ms |   0.024ms |   0.031ms |    55569.2 |   18.0ms |  20.79 MiB |       0.02 MiB |
| application / tokenize / 100 KiB                              |         10 |   4.771ms |   6.055ms |   6.055ms |      200.3 |   61.6ms |  72.49 MiB |       9.00 MiB |
| application / segment words / 100 characters                  |        500 |   0.107ms |   0.143ms |   0.180ms |     8538.5 |   81.4ms |  16.38 MiB |       0.02 MiB |
| application / segment words / 100 KiB                         |         10 |  59.649ms |  63.667ms |  63.667ms |       17.0 |  737.2ms | 136.55 MiB |      56.95 MiB |
| application / parse number / 100 characters                   |        500 |   0.006ms |   0.007ms |   0.010ms |   129582.6 |   16.6ms |   2.83 MiB |       0.00 MiB |
| application / parse number / 100 KiB                          |         10 |   0.635ms |   0.678ms |   0.678ms |     1550.6 |   17.5ms |  10.42 MiB |       2.66 MiB |
| application / parse date / 100 characters                     |        500 |   0.002ms |   0.002ms |   0.007ms |   252244.0 |    8.2ms |   1.88 MiB |       0.00 MiB |
| application / parse date / 100 KiB                            |         10 |   0.635ms |   0.770ms |   0.770ms |     1476.8 |   17.8ms |  10.42 MiB |       2.66 MiB |
| application / search keys / 100 characters                    |        500 |   0.060ms |   0.084ms |   0.112ms |    15059.1 |   54.8ms |  16.84 MiB |       0.03 MiB |
| application / search keys / 100 KiB                           |         10 |  22.868ms |  27.782ms |  27.782ms |       42.5 |  279.4ms |  40.39 MiB |       7.55 MiB |
| application / search keys (words, romanized) / 100 characters |        500 |   0.191ms |   0.260ms |   0.358ms |     4886.8 |  145.4ms |  61.90 MiB |       0.03 MiB |
| application / search keys (words, romanized) / 100 KiB        |         10 |  87.184ms |  88.846ms |  88.846ms |       11.5 | 1014.8ms | 223.70 MiB |      64.42 MiB |
| application / batch syllabify / 1 MB text                     |          3 |  28.317ms |  29.809ms |  29.809ms |       35.5 |   97.7ms |  60.96 MiB |       5.63 MiB |
| HTTP / syllabify / 100 characters                             |        125 |   0.184ms |   0.392ms |   0.523ms |     4601.8 |   45.2ms |  16.35 MiB |       0.28 MiB |
| HTTP / syllabify / 1 KiB                                      |         50 |   0.228ms |   0.357ms |   0.740ms |     3858.3 |   23.8ms |  12.63 MiB |       0.13 MiB |
| HTTP / syllabify / 10 KiB                                     |         13 |   1.166ms |   1.731ms |   1.731ms |      829.9 |   30.4ms |  18.32 MiB |       8.23 MiB |
| HTTP / syllabify / 100 KiB                                    |          3 |   9.795ms |  10.276ms |  10.276ms |      100.5 |   37.8ms |  38.65 MiB |      17.98 MiB |
| HTTP / batch syllabify / 1 MB text                            |          3 | 104.999ms | 110.627ms | 110.627ms |        9.4 |  443.5ms |  46.47 MiB |      96.20 MiB |

### Conversion and scanning (December 2026)

The Zawgyi↔Unicode engine re-sliced and re-flattened the unconverted text after
every replacement, so its time grew with the square of the input. It now matches
the same rules in place with sticky regular expressions and skips positions no
rule can match; its output is byte-identical (checked against the original
engine on the conversion corpus and 10,000 seeded random strings in
`packages/core/test/encoding-conversion-equivalence.test.ts`). Validation,
transliteration and tokenization now scan each input once instead of once per
step.

| 100 KiB, application core (p95 of 10) | Before |          After |
| ------------------------------------- | -----: | -------------: |
| convert Unicode→Zawgyi                |  143ms |        25–31ms |
| convert Zawgyi→Unicode                |  124ms |        21–23ms |
| transliterate                         |   18ms |        11–16ms |
| validate                              |    6ms | 6–10ms (noise) |
| tokenize                              |    7ms | 9–12ms (noise) |

BGN/PCGN romanization was added later (December 2026, same machine), measured on
the same text; ALA-LC ran at 8.8ms p95 in the same run, unchanged by the shared
syllable analysis.

Number and date parsing were added later (December 2026, same machine), measured
on the same Burmese text, which is neither: the worst case, reading the whole
input. Time is mostly the NFC pass; number parsing stops at once on text longer
than any number it writes.

Search keys were added later (December 2026, same machine, under a load average
near 50), measured on the same Burmese text. The syllable unit costs about a
tokenize plus a validation pass per syllable; the word unit with romanized keys
adds word segmentation and BGN/PCGN romanization per word, and its 100 KiB case
stays under the 100 ms p95 target with little margin.

Word segmentation was added later (December 2026, same machine); its 100 KiB
case is one unbroken run of Burmese (no spaces), the slowest shape. The word
data is decoded before timing, as the API does at startup (about 130 ms).

Before, conversion of 100 KiB missed the 100 ms target. Validation and
tokenization changed within run-to-run noise at this size.

These numbers are a development-machine reference, not a portable guarantee or a
CI gate. Production benchmarks must include the deployed network, container,
concurrency, and observability overhead.

## Initial targets

- p95 below 100 ms for ordinary authenticated requests up to 100 KiB on
  comparable hardware.
- p95 below 250 ms for a batch containing 1 MB of text.
- Peak RSS growth below 128 MiB while processing the 1 MB reference batch.

The baseline meets these targets without a result cache. Redis or another
distributed cache must not be introduced until production-shaped benchmarks show
a concrete need and a safe cache-key/invalidation design exists.
