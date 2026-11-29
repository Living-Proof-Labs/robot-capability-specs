// SPDX-License-Identifier: Apache-2.0
// The README's reference-demo path follows capability-verifier's own Quickstart and
// clones its latest release, a path that release's CI ran (`task demo`). It used to
// clone v1.0.1, three majors back, which no CI run covers (#116).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const README = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../README.md"),
  "utf8",
);
const VERIFIER = "https://github.com/Living-Proof-Labs/capability-verifier";
const INTRO = README.split("\n## ", 1)[0];

function demoBlock() {
  const blocks = [...INTRO.matchAll(/```sh\n([\s\S]*?)```/g)].map((m) => m[1]);
  const found = blocks.filter((block) => block.includes("capability-verifier.git"));
  assert.equal(found.length, 1, "one verifier demo block");
  return found[0];
}

test("the demo never clones a fixed capability-verifier release", () => {
  assert.doesNotMatch(INTRO, /capability-verifier\/tree\/v\d+\.\d+\.\d+/);
  assert.doesNotMatch(demoBlock(), /--branch v\d+\.\d+\.\d+/);
});

test("the demo resolves the verifier's latest release tag and clones it", () => {
  const block = demoBlock();
  assert.match(block, /git ls-remote --tags --refs --sort=-v:refname \\\n/);
  assert.ok(block.includes(`${VERIFIER}.git 'v*'`));
  assert.ok(block.includes(`git clone --branch "$tag" ${VERIFIER}.git`));
  assert.match(block.trimEnd(), /cd capability-verifier\ntask demo$/);
});

test("the demo links the verifier's own Quickstart and latest release", () => {
  assert.ok(INTRO.includes(`(${VERIFIER}#quickstart)`));
  assert.ok(INTRO.includes(`(${VERIFIER}/releases/latest)`));
});

test("the old v1.0.1 26-test report is no longer offered as the current example", () => {
  assert.ok(!INTRO.includes("runs/120847135184"));
  assert.doesNotMatch(INTRO, /26-test report/);
});
