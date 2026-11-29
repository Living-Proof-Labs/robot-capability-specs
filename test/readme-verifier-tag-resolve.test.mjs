// SPDX-License-Identifier: Apache-2.0
// Runs the README's verifier tag-resolve step (#116) against a local repository, so the
// pipeline itself is checked, not only its text: it must pick the highest v* release by
// version order (v4.10.0 above v4.9.0), never a peeled ^{} ref, and never a non-v tag.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";

const README = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../README.md"),
  "utf8",
);
const INTRO = README.split("\n## ", 1)[0];
const VERIFIER_GIT = "https://github.com/Living-Proof-Labs/capability-verifier.git";

function resolveStep() {
  const block = [...INTRO.matchAll(/```sh\n([\s\S]*?)```/g)]
    .map((m) => m[1])
    .find((b) => b.includes("capability-verifier.git"));
  assert.ok(block, "verifier demo block");
  const step = block.split("\ngit clone ", 1)[0];
  assert.match(step, /^tag=\$\(git ls-remote [\s\S]*\)$/);
  assert.ok(step.includes(VERIFIER_GIT));
  return step;
}

test("the README tag-resolve step picks the highest v* release tag", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "readme-tag-resolve-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid",
    GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid",
    GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
  };
  const git = (...args) => execFileSync("git", args, { cwd: dir, env, stdio: "pipe" });
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "x");
  for (const tag of ["v1.0.1", "v4.2.1", "v4.9.0"]) git("tag", tag);
  for (const tag of ["v4.10.0", "v3.3.2"]) git("tag", "-a", tag, "-m", tag);
  git("tag", "zz-not-a-release");

  const script = resolveStep().replace(VERIFIER_GIT, pathToFileURL(dir).href) + '\nprintf %s "$tag"';
  const result = spawnSync("bash", ["-eo", "pipefail", "-c", script], { env, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "v4.10.0");
});

test("the catalog sentence names no catalog version and points at specs.lock.json", () => {
  assert.ok(INTRO.includes("`specs.lock.json`"));
  assert.doesNotMatch(INTRO, /consumes catalog \*\*v\d/);
});
