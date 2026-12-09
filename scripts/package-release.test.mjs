import assert from 'node:assert/strict';
import test from 'node:test';
import { validateArchiveFiles, validateManifest } from './package-release.mjs';

const files = [
  'package/package.json',
  'package/README.md',
  'package/LICENSE',
  'package/dist/index.js',
  'package/dist/index.d.ts',
];
test('package allowlist rejects source, secrets, missing declarations and unsafe paths', () => {
  validateArchiveFiles(files);
  for (const file of [
    'package/.env',
    'package/src/index.ts',
    'package/../outside.js',
    '/package/LICENSE',
    'package/node_modules/a.js',
    'package/dist/index.js.map',
  ])
    assert.throws(() => validateArchiveFiles([...files, file]));
  assert.throws(() => validateArchiveFiles(files.slice(0, -1)));
});
test('packed manifests require resolved dependencies and public ESM declarations', () => {
  const pkg = {
    name: '@myanlex/core',
    type: 'module',
    publishConfig: { access: 'public' },
    exports: { '.': { import: './dist/index.js', types: './dist/index.d.ts' } },
    dependencies: { '@myanlex/types': '0.0.0' },
  };
  const versions = { '@myanlex/types': '0.0.0' };
  validateManifest(pkg, versions);
  for (const dependencies of [
    { '@myanlex/types': 'workspace:*' },
    { '@myanlex/types': '0.0.1' },
    { '@nestjs/core': '12.0.3' },
  ])
    assert.throws(() => validateManifest({ ...pkg, dependencies }, versions));
  assert.throws(() => validateManifest({ ...pkg, private: true }, versions));
  assert.throws(() =>
    validateManifest(
      { ...pkg, devDependencies: { typescript: 'catalog:' } },
      versions,
    ),
  );
});

test('publication uses the verified archives in dependency order and resumes', async () => {
  const { planPublication, distTagFor } = await import('./publish-npm.mjs');
  const version = '0.1.0-beta.1';
  const packages = ['sdk', 'application', 'types', 'core'].map((name) => ({
    name: `@myanlex/${name}`,
    version,
    filename: `myanlex-${name}-${version}.tgz`,
    sha256: `hash-${name}`,
  }));
  const manifest = {
    format: 'myanlex-package-set-v1',
    sourceCommit: 'abc',
    dirty: false,
    packages,
  };
  const verification = {
    format: 'myanlex-package-verification-v1',
    sourceCommit: 'abc',
    packages: packages.map(({ name, sha256 }) => ({ name, sha256 })),
  };
  const plan = planPublication({
    manifest,
    verification,
    version,
    published: (name) => name === '@myanlex/types',
  });
  assert.deepEqual(
    plan.map(({ name, skip, tag }) => [name, skip, tag]),
    [
      ['@myanlex/types', true, 'beta'],
      ['@myanlex/core', false, 'beta'],
      ['@myanlex/application', false, 'beta'],
      ['@myanlex/sdk', false, 'beta'],
    ],
  );
  const never = () => false;
  for (const broken of [
    { manifest: { ...manifest, dirty: true }, verification },
    { manifest, verification: undefined },
    { manifest, verification: { ...verification, sourceCommit: 'other' } },
    {
      manifest,
      verification: {
        ...verification,
        packages: verification.packages.map((pkg) => ({ ...pkg, sha256: 'x' })),
      },
    },
    { manifest: { ...manifest, packages: packages.slice(1) }, verification },
  ])
    assert.throws(() =>
      planPublication({ ...broken, version, published: never }),
    );
  assert.throws(() =>
    planPublication({
      manifest,
      verification,
      version: '0.1.0-beta.2',
      published: never,
    }),
  );
  assert.equal(distTagFor('0.1.0'), 'latest');
  assert.throws(() => distTagFor('0.1.0-rc.1'));
});

test('publication waits for npm to show an accepted version', async () => {
  const { waitForVersion, alreadyPublished } =
    await import('./publish-npm.mjs');
  let checks = 0;
  const waits = [];
  await waitForVersion('@myanlex/types', '0.1.0-beta.1', {
    published: () => ++checks === 3,
    wait: async (ms) => waits.push(ms),
  });
  assert.equal(checks, 3);
  assert.deepEqual(waits, [10_000, 10_000]);
  await assert.rejects(
    waitForVersion('@myanlex/types', '0.1.0-beta.1', {
      published: () => false,
      attempts: 2,
      wait: async () => {},
    }),
    /not visible on npm/u,
  );
  assert.ok(
    alreadyPublished(
      'npm error 403 You cannot publish over the previously published versions: 0.1.0-beta.1.',
    ),
  );
  assert.ok(!alreadyPublished('npm error 404 Not Found'));
});

test('latest follows the newest beta only until a stable version exists', async () => {
  const { moveLatestTo } = await import('./publish-npm.mjs');
  assert.equal(
    moveLatestTo('0.1.0-beta.2', ['0.1.0-beta.0', '0.1.0-beta.1']),
    true,
  );
  assert.equal(
    moveLatestTo('0.1.0-beta.1', ['0.0.0-stage', '0.1.0-beta.0']),
    true,
  );
  assert.equal(moveLatestTo('0.2.0-beta.0', ['0.1.0-beta.1', '0.1.0']), false);
  assert.equal(moveLatestTo('0.1.0', ['0.1.0-beta.1']), false);
});
