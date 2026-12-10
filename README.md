<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="packages/brand/src/svg/lockup-dark.svg">
    <img src="packages/brand/src/svg/lockup.svg" alt="MyanLex" height="56">
  </picture>
</h1>

[![CI](https://github.com/mixin27/myanlex/actions/workflows/ci.yml/badge.svg)](https://github.com/mixin27/myanlex/actions/workflows/ci.yml)

MyanLex is an open-source, developer-focused toolkit for processing
Myanmar-language text.

Run it locally with npm (`@myanlex/application`, no server or key), or call the
hosted HTTP API from any language. This repository holds the engine, its SDKs,
the API contract, the corpora and the public docs. The hosted API and the
MyanLex platform are a separate service that runs this engine from npm
([ADR-0030](docs/decisions/0030-local-engine-first.md),
[ADR-0031](docs/decisions/0031-engine-only-repository.md)).

The project is being built from the language engine outward: a deterministic,
framework-independent core first, followed by stable APIs and SDKs. Linguistic
correctness and a reviewed regression corpus take priority over implementation
convenience.

## Status

MyanLex is in early development. The engine provides Unicode code-point
handling, deterministic character classification, safe Unicode normalization,
Burmese orthographic syllabification, structural orthography validation,
conservative Unicode/Zawgyi detection and explicit conversion in both
directions, ALA-LC 2011 transliteration, BGN/PCGN 1970 romanization,
Myanmar-aware tokenization, word segmentation, Burmese numbers and dates, and
search keys, each with a written specification and a reviewed regression corpus.
The application layer adds input limits and ordered batches, and the OpenAPI
3.2.1 contract describes the hosted HTTP API the SDKs call.

The packages are betas: do not treat their interfaces as stable production
contracts yet.

NLP quality validation and RC1 preparation are documented in
[the quality workflow](docs/quality/README.md). Run `pnpm quality:report` to
generate corpus results and the independent-review queue. Passing regression
tests is not a measured linguistic accuracy score or release approval.

## Capabilities

- Myanmar Unicode and Zawgyi detection
- Explicit Unicode and Zawgyi conversion
- ALA-LC 2011 Myanmar-to-Latin transliteration
- BGN/PCGN 1970 romanization of Burmese place names;
  [specification](docs/linguistic/transliteration-bgn-pcgn.md)
- Unicode normalization
- Myanmar syllabification
- Structural Burmese orthography validation
- Myanmar-aware tokenization and Myanmar/Latin mixed-script reporting
- Statistical Burmese word segmentation with the myWord word dictionaries;
  [specification](docs/linguistic/word-segmentation.md)
- Burmese numbers in Myanmar digits and words, written and read back;
  [specification](docs/linguistic/burmese-numbers.md)
- Gregorian dates in Burmese, written and read back;
  [specification](docs/linguistic/burmese-gregorian-dates.md)
- Search keys for indexing and matching Burmese text, folding look-alike
  spellings and mark order, with optional romanized keys;
  [specification](docs/linguistic/search-keys.md)
- Framework-independent application services with Unicode input limits
- Ordered batches for every language operation, with per-item failures
- OpenAPI 3.2.1 contract for the hosted API's language operations and health
- Repeatable application performance benchmarks
- TypeScript, Dart and Python HTTP SDKs versioned as 0.1.0 betas; see
  [publishing](docs/publishing.md)

## Repository layout

```text
packages/
  core/              Framework-independent language engine
  application/       Framework-independent use cases and input policy
  types/             Shared public domain types
  sdk/               Typed native-fetch HTTP client
  myanlex_dart/      Pure Dart HTTP SDK
  myanlex_python/    Typed synchronous/asynchronous Python HTTP SDK
  brand/             Logo and generated icons
apps/
  docs/              Public documentation site (Fumadocs)
corpus/              Reviewed linguistic regression data
examples/http/       Runnable HTTP examples used by the docs
docs/
  architecture/      Package boundaries
  linguistic/        Authoritative linguistic specifications
  decisions/         Architecture decision records
  performance/       Reproducible benchmark baselines and targets
  quality/           NLP quality and review workflow
openapi/             HTTP API contract for the SDKs and docs
```

## Requirements

- Node.js 24.21.0 (recommended via `.nvmrc`; compatible ranges are declared in
  `package.json`)
- pnpm 10.18.3 or a compatible pnpm 10 release

Enable Corepack if pnpm is not already available:

```sh
corepack enable
corepack prepare pnpm@10.18.3 --activate
```

## Development

```sh
pnpm install
pnpm check
```

Useful commands:

```sh
pnpm build
pnpm test
pnpm typecheck
pnpm lint
pnpm format
pnpm benchmark
pnpm quality:report
```

Read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting a change. Changes to
linguistic behavior must update the specification, corpus, tests, and
implementation together.

## Local packages and publishing

The engine runs without a server. Install it from npm (beta):

```sh
pnpm add @myanlex/application@beta
```

`@myanlex/application` and `@myanlex/core` process text locally without an API,
account or network once installed/bundled. Word segmentation and word-unit
search keys come from the separate `/words` entry, which carries the word data.
HTTP SDKs are separate clients, not offline engines. Browser consumers should
run the local engine in a worker; offline page loading is the consuming
application's responsibility.

Run `pnpm packages:verify` to build archives and test an isolated consumer with
network-disabled browser processing. See
[package distribution and publishing](docs/publishing.md) for setup,
compatibility evidence, Changesets, and the separate npm/pub.dev/PyPI release
procedures. These preparation commands never publish anything.

## TypeScript SDK

The workspace includes [`@myanlex/sdk`](packages/sdk/README.md), a thin
native-fetch client for language and batch operations, with typed errors,
timeouts, and caller cancellation. Keep API keys on your server. It is on npm as
a beta (`@myanlex/sdk@beta`). Its tests check every method against
`openapi/openapi.yaml`.

## Dart SDK

[`myanlex_dart`](packages/myanlex_dart/README.md) provides typed language and
batch methods, cancellation, deadlines, and quota-aware errors. Created with the
official Dart CLI package template; currently available as a local path
dependency only. Keep keys server-side.

## Developer guide

Run `pnpm --filter @myanlex/docs dev` and open http://localhost:3002 for the MDX
documentation site. See the [repository guide](docs/developer-guide.md) for
configuration and verification; `pnpm docs:site:smoke` checks the production
documentation build. See [release status](CHANGELOG.md) for what is available
and what remains.

## License

MyanLex source code is available under the [MIT License](LICENSE). Corpus
contributions must have clear provenance and compatible redistribution terms.
