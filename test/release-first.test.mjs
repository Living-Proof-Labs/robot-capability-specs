// SPDX-License-Identifier: Apache-2.0
// Release-first on main (#125). collaboration-guidelines docs/releases.md L99-103:
// verification gates `release`, `release` tags main first, and every job that builds,
// packages, or deploys a versioned artifact on main depends on `release` and uses its
// `version`, `git-tag` and `commit`. L174-180: no forecast on a normal main push; the
// read-only version workflow is for pull requests and workflow_dispatch replay retries.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import YAML from 'yaml';

const read = name => YAML.parse(readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8'));
const release = read('release.yml');
const verify = read('verify.yml');
const CANDIDATE = '/.github/workflows/semantic-release-candidate.yml@';
const PUBLISHED_AT_THIS_COMMIT = [
  "needs.release.outputs.draft-created == 'true'",
  "needs.publish-release.result == 'success'",
  "needs.release.outputs.version != ''",
  "needs.release.outputs.git-tag == format('v{0}', needs.release.outputs.version)",
  'needs.release.outputs.commit == github.sha',
];
const forecastJobs = workflow =>
  Object.entries(workflow.jobs).filter(([, job]) => String(job.uses ?? '').includes(CANDIDATE));
const asList = value => (Array.isArray(value) ? value : [value]);

// Evaluate a job `if` (==, !=, &&, ||, !, parentheses, strings, context names) for a
// normal main push. Unknown names, such as vars and inputs, read as ''.
function onMainPush(expression) {
  const context = { 'github.event_name': 'push', 'github.ref': 'refs/heads/main', 'github.base_ref': '' };
  const tokens = String(expression)
    .replace(/^\$\{\{|\}\}$/g, '')
    .match(/'[^']*'|==|!=|&&|\|\||[()!]|[\w.-]+/g);
  let at = 0;
  const peek = () => tokens[at];
  const primary = () => {
    const token = tokens[at++];
    if (token === '(') {
      const value = or();
      assert.equal(tokens[at++], ')');
      return value;
    }
    if (token === '!') return !truthy(primary());
    if (token.startsWith("'")) return token.slice(1, -1);
    if (token === 'true' || token === 'false') return token === 'true';
    return context[token] ?? '';
  };
  const truthy = value => value !== '' && value !== false;
  const compare = () => {
    let left = primary();
    while (peek() === '==' || peek() === '!=') {
      const op = tokens[at++];
      const right = primary();
      left = op === '==' ? left === right : left !== right;
    }
    return left;
  };
  const and = () => {
    let value = compare();
    while (peek() === '&&') {
      at++;
      const right = compare();
      value = truthy(value) && truthy(right);
    }
    return value;
  };
  const or = () => {
    let value = and();
    while (peek() === '||') {
      at++;
      const right = and();
      value = truthy(value) || truthy(right);
    }
    return value;
  };
  const result = truthy(or());
  assert.equal(at, tokens.length, `unparsed: ${expression}`);
  return result;
}

test('every forecast caller skips a main push', () => {
  const found = [...forecastJobs(release), ...forecastJobs(verify)];
  assert.ok(found.length > 0, 'no semantic-release-candidate caller');
  for (const [name, job] of found) {
    const condition = String(job.if ?? '');
    assert.ok(condition, `${name} has no if, so it runs on main pushes`);
    assert.equal(onMainPush(condition), false, `${name} runs on a main push: ${condition}`);
    assert.match(condition, /github\.event_name == '(pull_request|workflow_dispatch)'/, name);
  }
});

test('nothing on the release path reads the forecast', () => {
  for (const name of ['verify', 'package-parity', 'release', 'package-release', 'publish-release', 'manual-release', 'deploy-manual']) {
    const text = JSON.stringify(release.jobs[name]);
    for (const [forecast] of forecastJobs(release)) {
      assert.doesNotMatch(text, new RegExp(`needs\\.${forecast}\\.`), `${name} reads ${forecast}`);
    }
  }
});

test('an unversioned verify and an unversioned package build gate the release', () => {
  const { verify: check, 'package-parity': parity, release: writer } = release.jobs;
  assert.equal(check.uses, './.github/workflows/verify.yml');
  assert.match(check.if, /github\.event_name == 'push'/);
  assert.equal(check.with.manual_version, '');
  assert.equal(check.with.delivery, false);
  assert.match(parity.if, /github\.event_name == 'push'/);
  assert.equal(parity.needs, undefined);
  const build = parity.steps.find(step => String(step.run ?? '').includes('check-package-release.py'));
  assert.equal(build.run, 'python3 tooling/check-package-release.py --development "$GITHUB_SHA"');
  assert.equal(build.env?.LIVINGPROOF_PACKAGE_VERSION, undefined);
  assert.deepEqual(asList(writer.needs).sort(), ['package-parity', 'verify']);
  assert.match(writer.if, /github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
  assert.deepEqual(writer.with, { 'draft-release': true });
});

test('the versioned manual is built after the release from its outputs', () => {
  const manual = release.jobs['manual-release'];
  assert.deepEqual(asList(manual.needs).sort(), ['publish-release', 'release']);
  for (const term of PUBLISHED_AT_THIS_COMMIT) assert.ok(manual.if.includes(term), term);
  assert.equal(manual.uses, './.github/workflows/verify.yml');
  assert.deepEqual(manual.with, {
    delivery: true,
    manual_version: '${{ needs.release.outputs.version }}',
    source_commit: '${{ needs.release.outputs.commit }}',
    run_id: '${{ github.run_id }}',
    run_attempt: '${{ github.run_attempt }}',
  });
  assert.match(release.jobs.manual.if, /^github\.event_name == 'workflow_dispatch'/);
});

test('the deploy uses the manual built after the release', () => {
  const deploy = release.jobs['deploy-manual'];
  assert.deepEqual(asList(deploy.needs).sort(), ['manual-release', 'publish-release', 'release']);
  for (const term of [
    ...PUBLISHED_AT_THIS_COMMIT,
    "needs.manual-release.result == 'success'",
    'needs.manual-release.outputs.version == needs.release.outputs.version',
    'needs.manual-release.outputs.source_commit == github.sha',
  ]) {
    assert.ok(deploy.if.includes(term), term);
  }
  assert.equal(deploy.with.artifact_id, '${{ needs.manual-release.outputs.artifact_id }}');
  assert.equal(deploy.with.artifact_digest, '${{ needs.manual-release.outputs.artifact_digest }}');
  assert.equal(deploy.with.release_version, '${{ needs.release.outputs.version }}');
  assert.equal(deploy.with.run_id, '${{ github.run_id }}');
  assert.equal(deploy.with.run_attempt, '${{ github.run_attempt }}');
});


test('only the exact protected main draft receives verified Python release assets', () => {
  const build = release.jobs['package-release'];
  const upload = release.jobs['publish-release'];
  assert.deepEqual(asList(build.needs), ['release']);
  assert.deepEqual(asList(upload.needs).sort(), ['package-release', 'release']);
  assert.deepEqual(build.permissions, { contents: 'read' });
  assert.deepEqual(upload.permissions, { contents: 'write' });
  for (const job of [build, upload]) {
    for (const term of [
      "github.event_name == 'push'",
      "github.ref == 'refs/heads/main'",
      "github.repository == 'Living-Proof-Labs/robot-capability-specs'",
      'github.ref_protected',
      "needs.release.outputs.draft-created == 'true'",
      'needs.release.outputs.commit == github.sha',
    ]) assert.ok(job.if.includes(term), term);
    assert.equal(job['continue-on-error'], undefined);
  }
  assert.equal(build.steps[0].with.ref, '${{ needs.release.outputs.git-tag }}');
  assert.equal(build.steps[0].with['persist-credentials'], false);
  assert.match(build.steps[1].run, /check-package-release\.py --release-assets/);
  assert.equal(upload.steps[0].with['artifact-ids'], '${{ needs.package-release.outputs.artifact-id }}');
  assert.equal(upload.steps[1].env.CHECKSUM_DIGEST, '${{ needs.package-release.outputs.checksum-digest }}');
  assert.match(upload.steps[1].run, /sha256sum --check --strict SHA256SUMS/);
  assert.match(upload.steps[2].uses, /\/actions\/publish-draft-release@[0-9a-f]{40}$/);
  assert.equal(upload.steps[2].with['asset-policy'], 'strict');
  assert.deepEqual(upload.steps[2].with.assets.trim().split('\n'), [
    'dist/livingproof_scenario_parameters-*.whl',
    'dist/livingproof_scenario_parameters-*.tar.gz',
    'dist/SHA256SUMS',
  ]);
});

test('PyPI can only follow a normal protected release and only OIDC publish owns a credential', () => {
  const queue = release.jobs['queue-pypi'];
  assert.deepEqual(queue.permissions, { contents: 'read', actions: 'write' });
  assert.deepEqual(queue.needs, ['release', 'package-release', 'publish-release', 'deploy-manual']);
  for (const term of ["github.event_name == 'push'", "github.ref == 'refs/heads/main'",
    'github.ref_protected', 'needs.release.outputs.commit == github.sha']) assert.ok(queue.if.includes(term));
  assert.equal(queue.steps.length, 1);
  assert.match(queue.steps[0].uses, /\/dispatch-pypi@75fd9fa12193002657426e4dcd61611e1efa41f5$/);
  const receiver = read('publish-pypi.yml');
  assert.deepEqual(Object.keys(receiver.on), ['workflow_dispatch']);
  assert.deepEqual(receiver.permissions, {});
  const { prepare, publish } = receiver.jobs;
  assert.deepEqual(prepare.permissions, { actions: 'read', contents: 'read' });
  assert.equal(prepare.environment, undefined);
  assert.deepEqual(publish.permissions, { 'id-token': 'write' });
  assert.equal(publish.environment, 'pypi');
  assert.equal(publish.needs, 'prepare');
  for (const job of [prepare, publish]) {
    assert.match(job.if, /github.actor == 'github-actions\[bot\]'/);
    assert.match(job.if, /github.ref == 'refs\/heads\/main' && github.ref_protected/);
  }
  assert.match(prepare.steps[3].uses, /\/check-pypi-metadata@75fd9fa/);
  assert.match(publish.steps[1].uses, /\/verify-pypi@75fd9fa/);
  assert.match(publish.steps[2].uses, /^pypa\/gh-action-pypi-publish@7245906/);
});
