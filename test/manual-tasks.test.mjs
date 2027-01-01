// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The shared build-manual action runs task manual:setup, manual:build and
// manual:verify from the release tag. Each must resolve to a task.
for (const name of ['manual:setup', 'manual:build', 'manual:verify']) {
  test(`task ${name} resolves for the shared build-manual action`, () => {
    const result = spawnSync('task', ['--dry', name], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(result.status, 0, `task ${name} failed: ${result.stderr}`);
  });
}

function buildInfo() {
  return JSON.parse(readFileSync(path.join(ROOT, 'artifacts/manual/html/build.json'), 'utf8'));
}

function runBuild(extraEnv) {
  const env = { ...process.env, MANUAL_VERSION: '5.7.2', ...extraEnv };
  delete env.MANUAL_RUN_ID;
  delete env.MANUAL_RUN_ATTEMPT;
  for (const [key, value] of Object.entries(extraEnv)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return spawnSync('task', ['manual:build'], { cwd: ROOT, encoding: 'utf8', env });
}

test('manual:build records the workflow run identity supplied by the shared action environment', () => {
  const result = runBuild({ GITHUB_RUN_ID: '4242', GITHUB_RUN_ATTEMPT: '2' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const info = buildInfo();
  assert.equal(info.version, '5.7.2');
  assert.equal(String(info.run_id), '4242');
  assert.equal(String(info.run_attempt), '2');
});

test('manual:build keeps an explicit manual run identity over the workflow run', () => {
  const result = runBuild({
    MANUAL_RUN_ID: '99',
    MANUAL_RUN_ATTEMPT: '3',
    GITHUB_RUN_ID: '1',
    GITHUB_RUN_ATTEMPT: '1',
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const info = buildInfo();
  assert.equal(String(info.run_id), '99');
  assert.equal(String(info.run_attempt), '3');
});
