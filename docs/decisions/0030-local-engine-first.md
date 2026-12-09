# 0030 — Local engine first; the API serves the platform

Status: accepted. Amended by [0031](0031-engine-only-repository.md): the API,
its parity test and the platform now live in a separate private repository.

The engine (`@myanlex/types`, `@myanlex/core`, `@myanlex/application`) runs
anywhere JavaScript runs, with no server, account, key or quota. Every operation
the HTTP API offers is a method in those packages, and the API itself is a thin
layer over them (ADR-0004). Until now the project was presented as an API first,
with paid per-call usage as the product. A dedicated platform built on the
engine is planned instead; what it will be is not decided yet.

## Decision

- **The npm packages are the main way to use the engine.** Docs, READMEs and
  examples lead with installing the packages and running locally. The HTTP API
  is the option for apps that aren't JavaScript, for teams that want the engine
  on their own server, and for clients that can't carry the word data.
- **The API stays in step with the packages.** It runs the same engine build and
  returns exactly what the packages return.
  `apps/api/test/engine-parity.test.ts` checks every language route in the
  OpenAPI contract against the engine, and fails when a route is added without a
  sample. Every result names its profile, so any drift is visible to callers.
- **New API work serves the coming platform.** Accounts, organizations, saved
  work and teams are kept and extended as the platform needs them. New language
  operations land in the packages first and reach the API through the same
  application methods; no API-only language behavior.
- **Billing and quotas are frozen, not removed.** Plans, metering, invoices and
  payments keep working as they are (ADR-0023 to ADR-0026), but get no new
  pricing work until the platform is defined. Self-hosters can still turn quotas
  off.

## Consequences

- Python and Dart users still need the API: their SDKs are HTTP clients
  (ADR-0014, ADR-0018). Native ports remain a separate decision, to be checked
  against the same corpus files.
- Engine releases follow the npm release process (ADR-0020, docs/publishing.md);
  an API deployment is not needed to ship engine changes.
- The platform's requirements will drive the next API ADRs.
