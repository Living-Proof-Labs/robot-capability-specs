// SPDX-License-Identifier: Apache-2.0
// Guidelines policy and Release Action have separate versions.
// Offline: check both callers against the recorded interface. LIVINGPROOF_NETWORK=1
// also compares that interface with the pinned Release Action tag.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const REPO = "Living-Proof-Labs/release-action";
const TAG = /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
function usesRe() {
  return /^\s+uses:\s*Living-Proof-Labs\/release-action\/\.github\/workflows\/([\w.-]+\.ya?ml)@(\S+)\s*$/gm;
}
const PRESET = /^github>Living-Proof-Labs\/collaboration-guidelines:renovate-(?:preset|batching\/(?:roots|consumers|leaves))#(.+)$/;
const INTERFACES = {
  'semantic-release.yml': {
    contents: 'write',
    inputs: new Set(['dry-run', 'draft-release', 'expected-version', 'expected-commit']),
    outputs: new Set(['draft-created', 'published', 'version', 'git-tag', 'commit', 'release-url']),
  },
  'semantic-release-candidate.yml': {
    contents: 'read',
    inputs: new Set(['replay-tag']),
    outputs: new Set(['semver-version', 'pep440-version', 'debian-version', 'version', 'git-tag', 'commit', 'run-id', 'run-attempt']),
  },
};

function root() {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (;;) {
    if (existsSync(join(dir, "renovate.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error("could not find the repository root (renovate.json)");
    dir = parent;
  }
}

const ROOT = root();

const WORKFLOWS = [".github/workflows/verify.yml", ".github/workflows/release.yml"];

function releaseCalls(text) {
  const calls = {};
  for (const match of text.matchAll(usesRe())) {
    const before = text.slice(0, match.index);
    const headers = [...before.matchAll(/^  ([A-Za-z0-9_-]+):\s*$/gm)].map((m) => m[1]);
    assert.ok(headers.length, "expected a job name above the release workflow call");
    calls[headers.at(-1)] = { file: match[1], ref: match[2] };
  }
  return calls;
}

function presetRefs(config = null) {
  config = config ?? JSON.parse(readFileSync(join(ROOT, "renovate.json"), "utf8"));
  return (config.extends ?? []).map((item) => item.match(PRESET)?.[1]).filter(Boolean);
}

function jobBlock(text, job) {
  const start = text.search(new RegExp(`^  ${job}:\\n`, "m"));
  assert.ok(start >= 0, `job ${job} not found`);
  const after = start + `  ${job}:\n`.length;
  const later = text.slice(after).match(/^  [A-Za-z0-9_-]+:\s*$/m);
  const end = later ? after + later.index : text.length;
  return text.slice(start, end);
}

function mapping(block, key, indent = 4) {
  const pad = " ".repeat(indent);
  const inner = " ".repeat(indent + 2);
  const found = block.match(new RegExp(`^${pad}${key}:\\n((?:${inner}.*\\n)*)`, "m"));
  if (!found) return {};
  const out = {};
  for (const row of found[1].matchAll(new RegExp(`^${inner}([A-Za-z0-9_-]+):\\s*(\\S+)`, "gm"))) {
    out[row[1]] = row[2];
  }
  return out;
}

function workflowCallKeys(shared, section) {
  const call = shared.match(/^  workflow_call:\n((?:    .*\n)+)/m);
  assert.ok(call, "expected a workflow_call interface");
  const found = call[1].match(new RegExp(`^    ${section}:\\n((?:      .*\\n)+)`, "m"));
  if (!found) return new Set();
  return new Set([...found[1].matchAll(/^      ([A-Za-z0-9_-]+):/gm)].map((m) => m[1]));
}

const readWorkflow = (name) => readFileSync(join(ROOT, name), "utf8");
const allCalls = () => WORKFLOWS.flatMap((name) => Object.values(releaseCalls(readWorkflow(name))));
const skipNetwork = process.env.LIVINGPROOF_NETWORK ? false : "set LIVINGPROOF_NETWORK=1";

test("Guidelines preset and Release Action pins independently use full release tags", () => {
  const presets = presetRefs();
  assert.equal(presets.length, 1, "expected one Guidelines Renovate preset");
  assert.match(presets[0], TAG);
  const calls = allCalls();
  assert.equal(calls.length, 3, "expected one stable and two candidate calls");
  for (const { ref } of calls) assert.match(ref, TAG);
  assert.equal(new Set(calls.map(({ ref }) => ref)).size, 1, "release and candidate share one Release Action tag");
});

function assertReleaseInterfaces(text, count) {
  const calls = releaseCalls(text);
  assert.equal(Object.keys(calls).length, count, "unexpected number of Release Action calls");
  for (const [name, match] of Object.entries(calls)) {
    const api = INTERFACES[match.file];
    assert.ok(api, `unknown shared workflow ${match.file}`);
    const block = jobBlock(text, name);
    for (const key of Object.keys(mapping(block, "with"))) assert.ok(api.inputs.has(key), key);
    assert.equal(mapping(block, "permissions").contents, api.contents);
    const outputPattern = new RegExp(`needs\\.${name}\\.outputs\\.([\\w-]+)`, "g");
    for (const [, key] of text.matchAll(outputPattern)) {
      assert.ok(api.outputs.has(key), `unexpected output ${key}`);
    }
  }
}

test("both workflows use only the Release Action interfaces", () => {
  for (const [name, count] of [[WORKFLOWS[0], 1], [WORKFLOWS[1], 2]]) {
    assertReleaseInterfaces(readWorkflow(name), count);
  }
});

test("rejects an unknown stable release output", () => {
  const mutated = `${readWorkflow(WORKFLOWS[1])}\n# needs.release.outputs.tag\n`;
  assert.throws(() => assertReleaseInterfaces(mutated, 2), /unexpected output tag/);
});

test("recorded interface matches the pinned shared workflow", { skip: skipNetwork }, async () => {
  const refs = new Set(allCalls().map((call) => call.ref));
  assert.equal(refs.size, 1);
  const [ref] = refs;
  for (const file of new Set(allCalls().map((call) => call.file))) {
    const url = `https://raw.githubusercontent.com/${REPO}/${ref}/.github/workflows/${file}`;
    const response = await fetch(url);
    assert.ok(response.ok, `${url} -> ${response.status}`);
    const shared = await response.text();
    const api = INTERFACES[file];
    assert.deepEqual([...workflowCallKeys(shared, "inputs")].sort(), [...api.inputs].sort());
    assert.deepEqual([...workflowCallKeys(shared, "outputs")].sort(), [...api.outputs].sort());
  }
});
