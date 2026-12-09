# 0031 — Engine-only public repository

Status: accepted. Amends [0030](0030-local-engine-first.md).

Until now this repository held both the open-source engine and the hosted
platform: the NestJS API with accounts, keys, quotas and billing, the developer
console, the database, and deployment and operations. ADR-0030 made the npm
packages the main way to use the engine and pointed the API at a coming
platform. That platform's code is not meant to be open source.

## Decision

- **This repository holds the engine and what surrounds it:**
  - `@myanlex/types`, `@myanlex/core` and `@myanlex/application`;
  - the TypeScript, Dart and Python HTTP SDKs;
  - the OpenAPI contract the SDKs and docs follow;
  - the corpora, the linguistic specifications and the quality tooling;
  - the benchmarks;
  - the public docs site;
  - the release tooling.

  It stays MIT-licensed and public.

- **The hosted API and platform live in a separate private repository.** They
  install the engine from npm, pinned to an exact version. Engine changes reach
  the API only through a published release.
- **The contract is owned here.**
  - `openapi/openapi.yaml` describes the public language API: the language and
    batch routes and `/health`.
  - The platform's own routes (`/platform/*`, `/payments/*`, `/health/ready`)
    are described in the private repository.
  - The private repository checks that its spec serves every public route
    exactly as described here, including every schema those routes reference.
  - A public route changes here first.
- **Guarding the API's behavior.** The engine parity test from ADR-0030 and the
  live SDK and docs smokes run in the private repository's CI. That CI checks
  out this repository's `main` and runs its SDKs and documented examples against
  the API. Here, the SDK tests check every client method against the contract
  with mocked HTTP.
- **Earlier ADRs.** The platform ADRs (0005–0012, 0016, 0019, 0021–0027) moved
  to the private repository. Their numbers are not reused here. New ADRs in this
  repository continue from 0032; the private repository numbers its own
  from 0101.
- **History is kept.** Platform code that was published here before this
  decision stays in the history under the MIT license; it is not rewritten. Only
  later platform work is private.

## Consequences

- `pnpm check` and CI here need no database, Redis or Docker.
- A change to a public route needs two steps: change the contract here, then
  implement it in the private repository. The private repository's
  `public:contract` check fails until both agree.
- Behavior differences between the API and the engine are caught in the private
  repository's CI, not here. Every result names its profile, so API callers can
  still see which rules produced it.
- Self-hosting the full platform from this repository is no longer documented.
  The engine itself runs anywhere without a server.
