// Publishes a verified package set to npm: the exact tarballs that
// `pnpm packages:verify` packed and tested, never a fresh build.
//
//   node scripts/publish-npm.mjs <artifacts-dir> --version 0.1.0-beta.1 [--dry-run]
//
// Run by .github/workflows/publish-npm.yml with npm trusted publishing (OIDC);
// see docs/publishing.md. Versions already on npm are skipped, so a partly
// failed release resumes with the same artifacts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { publicPackages, readJson, sha256 } from './package-release.mjs';

/** Dependencies first: types, core, application, then the HTTP SDK. */
export const publishOrder = publicPackages.map((name) => `@myanlex/${name}`);

/** A version with a prerelease part is published with the `beta` tag. */
export function distTagFor(version) {
  const prerelease =
    /^\d+\.\d+\.\d+-([0-9A-Za-z-]+)(?:\.[0-9A-Za-z-]+)*$/u.exec(version);
  if (!prerelease) return 'latest';
  assert.equal(
    prerelease[1],
    'beta',
    `Only beta prereleases are published: ${version}`,
  );
  return 'beta';
}

/**
 * Until a stable version exists, `latest` follows the newest beta, so a plain
 * `npm install` gets it too (docs/publishing.md). Once any stable version is
 * on npm, a beta never moves `latest` again.
 */
export function moveLatestTo(version, versionsOnNpm) {
  return (
    distTagFor(version) === 'beta' &&
    !versionsOnNpm.some((existing) => !existing.includes('-'))
  );
}

/**
 * Checks the verified package set and returns what to publish, in order.
 * `published(name, version)` says whether npm already has that version.
 */
export function planPublication({
  manifest,
  verification,
  version,
  published,
}) {
  assert.equal(manifest.format, 'myanlex-package-set-v1');
  assert.equal(manifest.dirty, false, 'Artifacts come from a dirty checkout');
  assert.equal(
    verification?.format,
    'myanlex-package-verification-v1',
    'The package set has not passed packages:verify',
  );
  assert.equal(verification.sourceCommit, manifest.sourceCommit);
  assert.deepEqual(
    manifest.packages.map(({ name }) => name).sort(),
    [...publishOrder].sort(),
    'The package set must hold exactly the four public packages',
  );
  const verified = new Map(
    verification.packages.map(({ name, sha256 }) => [name, sha256]),
  );
  const tag = distTagFor(version);
  return publishOrder.map((name) => {
    const pkg = manifest.packages.find((entry) => entry.name === name);
    assert.equal(pkg.version, version, `${name} is ${pkg.version}`);
    assert.equal(
      verified.get(name),
      pkg.sha256,
      `${name} differs from the verified archive`,
    );
    return {
      name,
      version,
      filename: pkg.filename,
      sha256: pkg.sha256,
      tag,
      skip: published(name, version),
    };
  });
}

function onNpm(name, version) {
  try {
    const found = execFileSync(
      'npm',
      ['view', `${name}@${version}`, 'version', '--json', '--prefer-online'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim();
    return found !== '' && JSON.parse(found) === version;
  } catch (error) {
    if (
      /E404|is not in this registry|No match found/u.test(String(error.stderr))
    )
      return false;
    throw error;
  }
}

/**
 * npm accepts an upload before the version is visible ("may take a few
 * minutes to become available"), so wait for it before publishing the
 * packages that depend on it.
 */
export async function waitForVersion(
  name,
  version,
  { published = onNpm, attempts = 30, delayMs = 10_000, wait = sleep } = {},
) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (published(name, version)) return;
    if (attempt < attempts) await wait(delayMs);
  }
  throw new Error(
    `${name}@${version} was accepted but is not visible on npm after ${
      (attempts * delayMs) / 1000
    } s. Re-run the workflow later: published versions are skipped.`,
  );
}

/** npm refuses a version that exists, even one not visible yet. */
export const alreadyPublished = (output) =>
  /previously published versions|cannot publish over/iu.test(output);

function versionsOnNpm(name) {
  const found = execFileSync(
    'npm',
    ['view', name, 'versions', '--json', '--prefer-online'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim();
  return [JSON.parse(found)].flat();
}

/**
 * Points `latest` at the new beta where no stable version exists. Trusted
 * publishing may move tags only when the package's publisher allows
 * `npm dist-tag`; a failure here leaves the published versions in place.
 */
function updateLatest(version, dryRun) {
  const failed = [];
  for (const name of publishOrder) {
    if (!moveLatestTo(version, versionsOnNpm(name))) continue;
    const args = ['dist-tag', 'add', `${name}@${version}`, 'latest'];
    process.stdout.write(
      `npm ${args.join(' ')}${dryRun ? ' (dry run)' : ''}\n`,
    );
    if (dryRun) continue;
    try {
      execFileSync('npm', args, { stdio: 'inherit' });
    } catch {
      failed.push(name);
    }
  }
  assert.equal(
    failed.length,
    0,
    `Published ${version}, but could not move latest for ${failed.join(', ')}. ` +
      "Allow npm dist-tag in those packages' trusted publisher settings and " +
      're-run, or run npm dist-tag add yourself.',
  );
}

async function main(argv) {
  const artifacts = resolve(argv[0] ?? '');
  const versionIndex = argv.indexOf('--version');
  const version = versionIndex === -1 ? undefined : argv[versionIndex + 1];
  const dryRun = argv.includes('--dry-run');
  assert.ok(argv[0] && version, 'Usage: <artifacts-dir> --version <version>');
  const verificationPath = join(artifacts, 'verification.json');
  assert.ok(existsSync(verificationPath), 'Missing verification.json');
  const plan = planPublication({
    manifest: readJson(join(artifacts, 'manifest.json')),
    verification: readJson(verificationPath),
    version,
    published: onNpm,
  });
  for (const step of plan) {
    const archive = join(artifacts, step.filename);
    assert.equal(sha256(readFileSync(archive)), step.sha256);
    if (step.skip) {
      process.stdout.write(`${step.name}@${version} is on npm; skipped.\n`);
      continue;
    }
    const args = ['publish', archive, '--access', 'public', '--tag', step.tag];
    if (dryRun) args.push('--dry-run');
    process.stdout.write(`npm ${args.join(' ')}\n`);
    try {
      execFileSync('npm', args, { stdio: ['ignore', 'inherit', 'pipe'] });
    } catch (error) {
      const stderr = String(error.stderr ?? '');
      process.stderr.write(stderr);
      if (!alreadyPublished(stderr)) throw error;
      process.stdout.write(
        `${step.name}@${version} was already published; waiting for it.\n`,
      );
    }
    if (!dryRun) await waitForVersion(step.name, version);
  }
  updateLatest(version, dryRun);
  process.stdout.write(
    dryRun
      ? `Dry run of ${version} finished; nothing was published.\n`
      : `Published ${version} with dist-tag ${plan[0].tag}; latest checked.\n`,
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await main(process.argv.slice(2));
