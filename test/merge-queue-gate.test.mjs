// SPDX-License-Identifier: Apache-2.0
// The merge queue sees one "Repository verification gate" per queue commit (#125 follow-up).
// The queue pushes its commit to gh-readonly-queue/<base>/pr-<n>-<sha> and fires
// merge_group. A workflow that also runs on that push makes a second gate check run
// with the same required context. On PR #127 the queue tried to merge at 12:12:58Z
// while the push run's gate (check run 141840277188) had not finished, and dropped
// the PR with branch_protection_failure although the merge_group gate had passed.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import YAML from 'yaml';

const dir = new URL('../.github/workflows/', import.meta.url);
const workflows = readdirSync(dir)
  .filter(name => name.endsWith('.yml'))
  .map(name => [name, YAML.parse(readFileSync(new URL(name, dir), 'utf8'))]);
const QUEUE_BRANCH = 'gh-readonly-queue/main/pr-127-0b87bdbb0b27f6df9e1567cd7a2165b5479b4cec';

function glob(pattern) {
  const source = pattern
    .split(/(\*\*|\*)/)
    .map(part => (part === '**' ? '.*' : part === '*' ? '[^/]*' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')))
    .join('');
  return new RegExp(`^${source}$`);
}

// GitHub's branch filters: the last matching pattern wins, and `!` excludes.
function pushRunsOn(push, branch) {
  if (push === null || push === undefined) return false;
  if (push === true || (typeof push === 'object' && !push.branches && !push['branches-ignore'])) return true;
  if (push['branches-ignore']) return !push['branches-ignore'].some(p => glob(p).test(branch));
  let included = false;
  for (const pattern of push.branches) {
    const negated = pattern.startsWith('!');
    if (glob(negated ? pattern.slice(1) : pattern).test(branch)) included = !negated;
  }
  return included;
}

test('the branch filter matcher follows GitHub order and negation', () => {
  assert.equal(pushRunsOn({ branches: ['**'] }, QUEUE_BRANCH), true);
  assert.equal(pushRunsOn({ branches: ['**', '!gh-readonly-queue/**'] }, QUEUE_BRANCH), false);
  assert.equal(pushRunsOn({ branches: ['**', '!gh-readonly-queue/**'] }, 'main'), true);
  assert.equal(pushRunsOn({ branches: ['main'] }, QUEUE_BRANCH), false);
});

test('no workflow runs on the merge queue push, so the queue commit has one gate', () => {
  const queueRuns = workflows.filter(([, wf]) => wf.on && 'merge_group' in wf.on);
  assert.ok(queueRuns.some(([name]) => name === 'verify.yml'), 'verify.yml must run for merge_group');
  for (const [name, wf] of workflows) {
    if (!wf.on || !('push' in wf.on)) continue;
    assert.equal(pushRunsOn(wf.on.push, QUEUE_BRANCH), false, `${name} also runs on the queue push`);
  }
  const verify = workflows.find(([name]) => name === 'verify.yml')[1];
  assert.equal(pushRunsOn(verify.on.push, 'main'), true, 'Verify still runs on main pushes');
  assert.equal(pushRunsOn(verify.on.push, 'feature/x'), true, 'Verify still runs on branch pushes');
});
