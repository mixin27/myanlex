# RC1 preparation checklist

Status: **not approved for release or public beta**. This milestone supplies
evidence tooling and review material; it does not create an RC tag or deploy.

## NLP evidence

- [ ] Retain passing `pnpm check` and `pnpm quality:report` artifacts from the
      exact clean candidate commit, with dataset hashes and toolchain versions.
- [ ] Compare against an explicitly retained baseline; explain removed/changed
      cases and investigate every regression. No baseline means no historical
      regression claim.
- [ ] Complete the [independent reviewer workflow](reviewer-guide.md), resolve
      required corrections, and link reviewer names, dates and case
      dispositions.
- [ ] Review provenance/redistribution declarations and third-party notices;
      automated metadata presence checks are not legal approval.
- [ ] Resolve or explicitly scope the [coverage gaps](coverage-gaps.md). Do not
      publish an accuracy percentage from regression pass counts.
- [ ] Verify public beta limitations match the actual API, SDKs and profiles.
      Automatic mixed-text conversion remains deferred, not a hidden promise.

## Engineering and launch gates (separate evidence)

- [ ] Record package, SDK and docs checks, supported runtime checks and
      dependency audit results for the candidate (`pnpm check`,
      `pnpm packages:verify`, the Dart and Python package tests).
- [ ] Hosted API, security and deployment gates are tracked in the platform
      repository (ADR-0031). The API must run the candidate engine version and
      pass its engine parity test.
