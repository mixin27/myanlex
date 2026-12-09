# Changelog

## Unreleased

- Repository split (ADR-0031): this public repository now holds only the engine,
  the SDKs, the API contract, the corpora and the public docs. The hosted API,
  console, database and deployment moved to a separate private repository and
  use the engine from npm. The API contract here covers the language routes and
  `/health`. Earlier entries below describe platform work done in this
  repository before the split.

- Search keys (profile `burmese-search-keys-v1`): `/v1/search-keys` and
  `/v1/batch/search-keys` split text into syllable or word terms, each with a
  key for indexing and matching. Keys skip zero width spaces and similar
  controls, fold Latin case and accents, read a digit zero typed for wa as wa
  (before a dependent sign or a final, per UTN #11), sort Burmese marks typed
  out of storage order, and use NFC and ASCII digits; optional romanized keys
  use BGN/PCGN 1970. Zawgyi input is converted when `from` says so. Digit seven
  and ra are not folded (no source lists them). SDK methods `searchKey` and
  `batchSearchKeys` (`search_key`, `batch_search_keys` in Python), and a
  playground operation. A key is never a correction.
- Playground: write and read Burmese numbers and dates (operations
  `format_number`, `parse_number`, `format_date` and `parse_date`) locally or
  through the API, with style selection, saved runs and SDK snippets.
- Burmese numbers and Gregorian dates, from the Unicode CLDR `my` data (release
  49): `/v1/numbers/format` and `/v1/numbers/parse` write and read numbers in
  Myanmar digits (`၁၂,၃၄၅`) or spelled out (profile `burmese-numbers-v1`, values
  as decimal strings up to 18 integer and 18 fraction digits);
  `/v1/dates/format` and `/v1/dates/parse` write and read ISO dates in the full,
  long, medium and short styles (profile `burmese-gregorian-dates-v1`; short is
  not read). Text that is not a number or date reads as `null`. SDK methods
  `formatNumber`, `parseNumber`, `formatDate` and `parseDate` (`format_number`
  etc. in Python). No Myanmar calendar, ordinals or numbers inside running text.
- BGN/PCGN 1970 romanization (`bgn-pcgn-1970`, profile
  `bgn-pcgn-1970-mapping-v1`) for `/v1/transliterate` and its batch, from the
  UNGEGN copy of the system: sounds rather than letters, voicing and hyphens
  within a word (each run of Burmese syllables), no tones. Final `ည်` is left
  unromanized. ALA-LC now shares one syllable analysis with it, with
  byte-identical output. MLCTS is not implemented: no openly published primary
  table was found.
- Versioned language operations: detection, explicit Unicode/Zawgyi conversion,
  safe NFC normalization, Burmese orthographic syllabification and validation,
  ALA-LC mapping transliteration, and mixed-script tokenization.
- Batch syllabification and transliteration, bounded inputs and code-point
  spans.
- NestJS API with OpenAPI, Scalar and Swagger references.
- Self-hosted credentials/sessions, optional Google/GitHub login, dynamic
  organization permissions, projects and scoped API-key creation/revocation.
- Best-effort usage reporting, Redis-backed distributed burst limits and opt-in
  organization-wide PostgreSQL monthly quotas.
- Unpublished TypeScript and Dart HTTP SDKs with cancellation and typed errors.
- Dedicated public MDX site with search, code highlighting, language tabs,
  generated OpenAPI reference, and executable request examples.
- Batch routes for every language operation:
  `POST /v1/batch/{detect, normalize,convert,validate,tokenize,segment}`
  alongside the existing syllabify and transliterate batches, with matching
  application methods and TS, Dart and Python SDK methods. Conversion items
  carry their own direction and source check. Same limits and quota as existing
  batches.
- Burmese word segmentation (`burmese-words-myword-v1`): `POST /v1/segment`,
  `segmentWords` in the application (`@myanlex/application/words`) and `segment`
  in the TS, Dart and Python SDKs. Viterbi over syllables with the myWord word
  dictionaries (MIT), 1.06 MB gzipped in a separate entry point. Scored in
  `pnpm quality:report` against a 197-sentence draft evaluation set (F1 0.965;
  Node's ICU 0.924 for reference).
- Playground word segmentation: local and API modes on the same build; local
  mode loads the word data only when the operation is first run.
- Engine speed: Zawgyi↔Unicode conversion is linear instead of quadratic (100
  KiB in about 20–30 ms instead of 124–143 ms) with byte-identical output, and
  validation, transliteration and tokenization scan each input once. Benchmarks
  now cover every operation (`docs/performance/baseline.md`), and
  `pnpm quality:report` can score held-out evaluation sets by boundary
  precision, recall and F1.
- Checkout, ready for a payment provider: `payment_attempts`, a public signed
  callback route (`/v1/payments/callback/:provider`) that pays invoices through
  `recordPayment` idempotently, Pay now on invoices, checkout for self-service
  plan upgrades (applied when paid, expired after a day),
  `pnpm payments:expire`, and a test provider with a portal checkout page
  (`MYANLEX_PAYMENT_PROVIDER=test`, refused in production).
- Invoice PDFs: rendered on the server (paid invoices stamped PAID), attached to
  the issue email, reminders and receipts, downloadable from the portal and with
  `pnpm billing:invoices pdf`; issuer details from `MYANLEX_BILLING_ISSUER_NAME`
  and `MYANLEX_BILLING_ISSUER_ADDRESS`.
- Payment reports: report a bank or wallet transfer for an open invoice from the
  portal, with an optional JPEG, PNG or PDF receipt; operators confirm (the
  invoice is paid and a receipt emailed) or reject with a reason using
  `pnpm billing:payments`, and dunning waits up to 3 days while a report is
  reviewed.
- Usage alerts: 80% and 100% of the allowance and 90% of the overage ceiling,
  scanned every 15 minutes, emailed once a month to billing contacts with
  retries, and shown on the Billing page.
- Billing details: bill-to fields printed on invoices and kept as issued, and up
  to three billing emails, confirmed by link, that receive invoice mail instead
  of every billing manager.
- Production preparation (not deployed): a Dokploy Compose stack with Postgres
  and Redis on the host, an `ops` image, a release workflow that builds, scans
  and tags GHCR images and runs a smoke check, `ops:daily` with nightly backups,
  a lock and a Healthchecks heartbeat, `config:check` and production
  configuration rules, and `MYANLEX_TRUST_PROXY` for client addresses behind
  proxies.

This is a developer preview, not a production availability or linguistic
accuracy claim. Security/operational hardening and independent linguistic review
remain release gates. SDK publication and paid billing are not included.
