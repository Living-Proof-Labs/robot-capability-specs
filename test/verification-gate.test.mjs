// SPDX-License-Identifier: Apache-2.0
// The principal workflow ends in an always-running completeness gate that the merge queue can require.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const WORKFLOW = new URL("../.github/workflows/verify.yml", import.meta.url);
const GATE_NEEDS = ["version", "verify", "artifact-readback"];
// Jobs that deliberately sit outside the gate: they run only after a merge to main.
const OUTSIDE_GATE = [];

const text = () => readFileSync(WORKFLOW, "utf8");
const jobs = (source) => [...source.split("\njobs:\n")[1].matchAll(/^ {2}([\w-]+):\s*$/gm)].map((m) => m[1]);
const gateBlock = (source) => source.split("\n  verification-gate:\n")[1].split(/^ {2}(?=[\w-]+:\s*$)/m)[0];

function runGate(results, event) {
  const gate = gateBlock(text());
  const script = gate.match(/python3 - <<'PYTHON'\n([\s\S]*?)\n\s*PYTHON/)[1].replace(/^ {10}/gm, "");
  const allowed = gate.match(/ALLOWED_SKIPS: '([^']*)'/)[1];
  const needs = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, { result: v }]));
  return spawnSync("python3", ["-c", script], {
    env: { ...process.env, NEEDS_JSON: JSON.stringify(needs), ALLOWED_SKIPS: allowed, GITHUB_EVENT_NAME: event },
    encoding: "utf8",
  });
}

test("the workflow runs on merge_group", () => {
  assert.match(text(), /^ {2}merge_group:\n {4}types: \[checks_requested\]$/m);
});

test("the gate always runs and has the required name", () => {
  const gate = gateBlock(text());
  assert.match(gate, /^ {4}name: Repository verification gate$/m);
  assert.match(gate, /if: always\(\)/);
  assert.match(gate, /toJSON\(needs\)/);
});

test("the gate needs every verification job", () => {
  const source = text();
  const declared = gateBlock(source).match(/needs: \[([^\]]+)\]/)[1].split(",").map((s) => s.trim()).sort();
  assert.deepEqual(declared, [...GATE_NEEDS].sort());
  const others = jobs(source).filter((j) => j !== "verification-gate" && !OUTSIDE_GATE.includes(j));
  assert.deepEqual(others.sort(), [...GATE_NEEDS].sort(), "a new job must join the gate or be listed as post-merge only");
});

test("the gate passes only on complete success", () => {
  const allowedFor = (event) => JSON.parse(gateBlock(text()).match(/ALLOWED_SKIPS: '([^']*)'/)[1])[event] ?? [];
  for (const event of ["pull_request", "merge_group", "push"]) {
    assert.equal(runGate(Object.fromEntries(GATE_NEEDS.map((j) => [j, "success"])), event).status, 0);
    for (const bad of ["failure", "cancelled", "skipped", "neutral"]) {
      for (const job of GATE_NEEDS) {
        const results = Object.fromEntries(GATE_NEEDS.map((j) => [j, "success"]));
        results[job] = bad;
        const expectOk = bad === "skipped" && allowedFor(event).includes(job);
        assert.equal(runGate(results, event).status === 0, expectOk, `${event} ${job} ${bad}`);
      }
    }
  }
  assert.notEqual(runGate({}, "pull_request").status, 0);
  assert.notEqual(runGate(Object.fromEntries(GATE_NEEDS.map((j) => [j, "success"])), "issue_comment").status, 0);
});
