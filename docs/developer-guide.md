# Developer documentation

The dedicated site is in `apps/docs`, scaffolded with the official Fumadocs CLI.
It uses Next.js, Fumadocs MDX, Tailwind CSS v4, highlighted/copyable code
blocks, language tabs, steps, search, a TOC and theme switching. Its OpenAPI
reference is generated directly from `openapi/openapi.yaml`; there is no second
schema.

```sh
pnpm --filter @myanlex/docs dev
```

Open http://localhost:3002. Set `NEXT_PUBLIC_CONSOLE_URL` to the hosted
console's URL for deployment, then rebuild.

## Audience separation

- Public API consumers: quick start, authentication, language guides, batching,
  errors, SDKs and reference. No platform checkout is assumed.
- JavaScript developers: the local engine, with no server.
- Contributors: architecture, specifications, corpus provenance and test
  workflow.

Public MDX lives in `apps/docs/content/docs`. It is trusted source code, never
user-submitted content. No API proxy, key entry or account sessions are added to
the docs site.

## Preview notice and release

`apps/docs/src/lib/shared.ts` owns `developerPreview` and the notice text. The
banner appears site-wide; temporary SDK alternatives use `PreviewOnly`. Planned
registry commands are visibly marked unavailable by those notices. Before
disabling the flag, verify package ownership/names and versions, API and console
URLs, and installation examples. Removing notices does not publish packages or
deploy the API.

## Verification

The docs app tests content navigation and internal links, and checks that the
documented request bodies in `examples/http/contract-cases.ts` match the
contract. Its production HTTP smoke (`pnpm docs:site:smoke`) verifies generated
pages, search and the downloadable OpenAPI document. The runnable HTTP examples
are executed against the real API in the platform's own CI. `pnpm check`
includes docs linting, types and tests.
