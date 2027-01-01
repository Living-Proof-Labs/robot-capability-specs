// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
