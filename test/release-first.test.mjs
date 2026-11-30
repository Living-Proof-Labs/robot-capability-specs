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
  "needs.release.outputs.published == 'true'",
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
  for (const name of ['verify', 'package-parity', 'release', 'manual-release', 'deploy-manual']) {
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
  assert.equal(writer.with, undefined, 'no deprecated expected-* inputs');
});

test('the versioned manual is built after the release from its outputs', () => {
  const manual = release.jobs['manual-release'];
  assert.equal(manual.needs, 'release');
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
  assert.deepEqual(asList(deploy.needs).sort(), ['manual-release', 'release']);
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
