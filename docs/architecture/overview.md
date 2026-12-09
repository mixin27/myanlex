# Architecture overview

MyanLex is built from a framework-independent language engine outward.

```text
Applications and APIs
        |
Application services
        |
@myanlex/core
        |
Pure algorithms and domain types
```

The core owns deterministic text-processing behavior. It does not know about
HTTP, NestJS, databases, authentication, logging infrastructure, environment
variables, or deployment concerns.

## Initial packages

- `@myanlex/types` contains stable domain data structures shared at public
  boundaries.
- `@myanlex/core` contains Unicode handling and, as specifications mature,
  detection, normalization, conversion, syllabification, transliteration, and
  tokenization.
- `@myanlex/application` defines framework-independent use cases, input limits,
  and result envelopes. HTTP adapters depend on this package rather than calling
  the core directly.

Feature modules initially remain inside `@myanlex/core`. They should become
independently published packages only when a concrete consumer or versioning
requirement justifies that boundary.

## Application and HTTP boundaries

Application services accept well-formed Unicode strings of at most 100,000 code
points per operation. They do not infer encodings, normalization profiles, or
transliteration schemes. Every operation delegates to one documented core
profile and preserves its result without transport-specific fields.

The public HTTP contract is `openapi/openapi.yaml`. It uses OpenAPI 3.2.1,
versioned `/v1` servers, JSON request bodies, RFC 9457-compatible problem
responses, and bearer API-key authentication except for health checks. The
contract is linted in the normal `pnpm check` path, and the SDK tests check
every client method against it.

Batch-wide limits are enforced by `@myanlex/application`, so every consumer
receives the same protection. Individual text-validation failures are returned
in order without hiding unexpected internal errors.

The hosted HTTP API and the MyanLex platform live in a separate repository
([ADR-0031](../decisions/0031-engine-only-repository.md)). They implement this
contract through `@myanlex/application` installed from npm, and must not bypass
that boundary to call `@myanlex/core` directly.

## Delivery order

1. Linguistic specifications and corpus schemas.
2. Unicode scanner and centralized character classification.
3. Safe normalization and syllabification.
4. Additional language-engine capabilities.
5. Stable OpenAPI contract and HTTP API.
6. Developer platform and interactive API documentation.
7. SDKs and production hardening.
