// SPDX-License-Identifier: Apache-2.0
// Catalog conformance only: does not establish robot support or PASS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import Ajv2020 from 'ajv/dist/2020.js';
import { generateMessages } from '@cucumber/gherkin';
import { IdGenerator, SourceMediaType } from '@cucumber/messages';
import {
  referenceErrors, resolve, ScenarioParameterError,
} from '../tooling/scenario-parameters.mjs';
import { boundaryErrors, routeLength } from '../tooling/world-layout.mjs';

const json = p => JSON.parse(readFileSync(p, 'utf8'));
const digest = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const DIR = 'specs/scenarios/walk-hallway-backward-return/';
const WORLD_PATH = 'test/fixtures/worlds/hallway-open-0.9.0.world.json';
const MANIFEST_PATH = 'test/fixtures/worlds/hallway-open-0.9.0.release.json';
const compile = p => new Ajv2020({ allErrors: true, strict: true, strictRequired: false }).compile(json(p));
const isError = e => e instanceof ScenarioParameterError && e.status === 'ERROR';

test('walk-hallway-backward-return: v0.2 schemas validate and match world provenance', () => {
  const paramValidate = compile('specs/scenarios/scenario-parameters-v0.2.schema.json');
  const descValidate = compile('specs/scenarios/scenario-description-v0.2.schema.json');
  const p = json(DIR + 'parameters.json');
  const d = json(DIR + 'description.json');
  const source = json(DIR + 'world-source.json');
  const world = json(WORLD_PATH);

  assert.ok(paramValidate(p), JSON.stringify(paramValidate.errors));
  assert.ok(descValidate(d), JSON.stringify(descValidate.errors));
  assert.deepEqual(referenceErrors(p), []);
  assert.deepEqual(p.scenario, { id: 'walk-hallway-backward-return', revision: '0.2.0' });
  assert.deepEqual(p.scenario, d.scenario);
  assert.deepEqual(p.world, { id: world.id, content_version: world.content_version });
  assert.equal('command' in p, false);
  assert.equal('exit' in p.places, false, 'exit must be omitted so end boundaries do not end a round trip as mission-done');
  assert.equal(p.phases.length, 2);
  assert.equal(p.phases[0].kind, 'reach-region');
  assert.equal(p.phases[1].kind, 'return-to-region');
  assert.equal(p.phases[1].motion_mode, 'backward');
  assert.equal(p.phases[1].heading_tolerance_limit, 'heading_tolerance_deg');
  assert.equal(source.sha256, digest(WORLD_PATH));
  assert.equal(source.manifest_sha256, digest(MANIFEST_PATH));
  assert.equal(json(MANIFEST_PATH).files['world.json'], digest(WORLD_PATH));
  assert.deepEqual(boundaryErrors(world, ['entrance', 'exit']), []);
  assert.equal(routeLength(world, p.places), 5.5);

  const readme = readFileSync(DIR + 'README.md', 'utf8');
  assert.match(readme, /54 s/);
  assert.match(readme, /walk-hallway-backward-return/);
  assert.doesNotMatch(readme, /identical[- ]trials?|trial_policy|run_rule|"count"\s*:/i);
  assert.doesNotMatch(JSON.stringify(p), /"count"|trial_policy|run_rule|identical trials|repeatability/);
  assert.doesNotMatch(JSON.stringify(d), /"count"|trial_policy|run_rule|identical trials|repeatability/);
});

test('walk-hallway-backward-return: scenario regions lie inside hallway-open floor boundaries', () => {
  const p = json(DIR + 'parameters.json');
  const world = json(WORLD_PATH);
  const xs = world.boundaries.vertices.map(v => v[0]);
  const ys = world.boundaries.vertices.map(v => v[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  for (const [name, region] of Object.entries(p.regions)) {
    assert.ok(region.x[0] < region.x[1], `${name} x bounds`);
    assert.ok(region.y[0] < region.y[1], `${name} y bounds`);
    assert.ok(region.x[0] >= minX && region.x[1] <= maxX, `${name} x inside world`);
    assert.ok(region.y[0] >= minY && region.y[1] <= maxY, `${name} y inside world`);
  }
  const inside = (reg, pt) => reg.x[0] < pt[0] && pt[0] < reg.x[1] && reg.y[0] < pt[1] && pt[1] < reg.y[1];
  const spawnEntrance = world.places.find(x => x.name === 'spawn-entrance').position;
  const spawnExit = world.places.find(x => x.name === 'spawn-exit').position;
  assert.ok(inside(p.regions['return-region'], spawnEntrance));
  assert.ok(inside(p.regions['far-region'], spawnExit));
  assert.ok(p.regions['return-region'].x[1] < p.regions['far-region'].x[0], 'regions must be disjoint');
});

test('walk-hallway-backward-return: parameter cases resolve and negative mutations fail', () => {
  const p = json(DIR + 'parameters.json');
  const cases = json(DIR + 'parameter-cases.json');
  assert.equal(cases.format, 'livingproof-scenario-parameter-cases/0.1');
  for (const c of cases.cases) {
    if (c.expect.error) {
      assert.throws(() => resolve(p, c.inputs), isError, c.name);
      continue;
    }
    const r = resolve(p, c.inputs);
    assert.deepEqual(r.limits, c.expect.limits, c.name);
    assert.deepEqual(r.preconditions, c.expect.preconditions, c.name);
  }
  const badRegion = structuredClone(p);
  badRegion.regions['far-region'].x = [3.0, 1.5];
  assert.ok(referenceErrors(badRegion).some(e => e.includes('invalid axis-aligned bounds')));

  const missingRegion = structuredClone(p);
  missingRegion.phases[0].region = 'nowhere';
  assert.ok(referenceErrors(missingRegion).some(e => e.includes('names no region: nowhere')));

  const missingHeadingLimit = structuredClone(p);
  missingHeadingLimit.phases[1].heading_tolerance_limit = 'missing_heading_tol';
  assert.ok(referenceErrors(missingHeadingLimit).some(e => e.includes('heading_tolerance_limit names no limit: missing_heading_tol')));

  const dupPhase = structuredClone(p);
  dupPhase.phases[1].id = 'outbound';
  assert.ok(referenceErrors(dupPhase).some(e => e.includes('id is duplicated: outbound')));

  const missingPhase = structuredClone(p);
  missingPhase.checks[1].phase = 'nope';
  assert.ok(referenceErrors(missingPhase).some(e => e.includes('names no phase: nope')));

  const paramValidate = compile('specs/scenarios/scenario-parameters-v0.2.schema.json');
  const withTrials = structuredClone(p);
  withTrials.parameters.trials = { count: 1 };
  assert.equal(paramValidate(withTrials), false);
});

test('walk-hallway-backward-return: Gherkin parses cleanly with no numeric literals', () => {
  const path = DIR + 'walk-hallway-backward-return.feature';
  const text = readFileSync(path, 'utf8');
  const messages = generateMessages(
    text, path, SourceMediaType.TEXT_X_CUCUMBER_GHERKIN_PLAIN,
    { includeSource: false, includeGherkinDocument: true, includePickles: true, newId: IdGenerator.incrementing() },
  );
  const errors = messages.filter(m => m.parseError);
  assert.deepEqual(errors, []);
  const pickles = messages.filter(m => m.pickle).map(m => m.pickle);
  assert.ok(pickles.length >= 10);
  for (const pickle of pickles) {
    for (const step of pickle.steps) {
      assert.doesNotMatch(step.text, /\b\d+(?:\.\d+)?\b/, `numeric literal in step: ${step.text}`);
    }
  }
  const p = json(DIR + 'parameters.json');
  for (const check of p.checks) {
    assert.ok(text.includes(check.evaluator), `feature missing evaluator ${check.evaluator}`);
  }
  assert.doesNotMatch(text, /^\s*\|[^\n]*\btrials\b[^\n]*\|/m);
});
