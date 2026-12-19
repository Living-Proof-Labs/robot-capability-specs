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
const DIR = 'specs/scenarios/walk-corner-backward-return/';
const WORLD_PATH = 'test/fixtures/worlds/hallway-corner-0.3.0.world.json';
const MANIFEST_PATH = 'test/fixtures/worlds/hallway-corner-0.3.0.release.json';
const compile = p => new Ajv2020({ allErrors: true, strict: true, strictRequired: false }).compile(json(p));
const isError = e => e instanceof ScenarioParameterError && e.status === 'ERROR';

function insideCorridor(x, y) {
  const inWestArm = x >= -3.0 && x <= -0.75 && y >= -0.75 && y <= 0.75;
  const inCorner = x >= -0.75 && x <= 0.75 && y >= -0.75 && y <= 0.75;
  const inNorthArm = x >= -0.75 && x <= 0.75 && y >= 0.75 && y <= 3.0;
  return inWestArm || inCorner || inNorthArm;
}

test('walk-corner-backward-return: v0.2 schemas validate and match world provenance', () => {
  const paramValidate = compile('specs/scenarios/scenario-parameters-v0.2.schema.json');
  const descValidate = compile('specs/scenarios/scenario-description-v0.2.schema.json');
  const p = json(DIR + 'parameters.json');
  const d = json(DIR + 'description.json');
  const source = json(DIR + 'world-source.json');
  const world = json(WORLD_PATH);

  assert.ok(paramValidate(p), JSON.stringify(paramValidate.errors));
  assert.ok(descValidate(d), JSON.stringify(descValidate.errors));
  assert.deepEqual(referenceErrors(p), []);
  assert.deepEqual(p.scenario, { id: 'walk-corner-backward-return', revision: '0.1.0' });
  assert.deepEqual(p.scenario, d.scenario);
  assert.deepEqual(p.world, { id: world.id, content_version: world.content_version });
  assert.equal('command' in p, false);
  assert.equal('exit' in p.places, false, 'exit must be omitted so floor edges do not end a round trip as mission-done');
  assert.deepEqual(p.places.through, [], 'both corner traversals are enforced in phases');
  assert.equal(p.phases.some(ph => ph.kind === 'turn-in-region'), false, 'backward return must not require a turnaround phase');
  assert.equal(source.sha256, digest(WORLD_PATH));
  assert.equal(source.manifest_sha256, digest(MANIFEST_PATH));
  assert.equal(json(MANIFEST_PATH).files['world.json'], digest(WORLD_PATH));
  assert.deepEqual(boundaryErrors(world, ['end-west', 'end-north']), []);
  assert.equal(routeLength(world, p.places), 5.5);
  assert.deepEqual(
    d.mission.success_criteria.map(c => c.evaluator).sort(),
    p.checks.map(c => c.evaluator).sort(),
  );
  for (const key of ['heading_tolerance_deg', 'bend_heading_tolerance_deg', 'min_backward_fraction', 'movement_deadband']) {
    assert.deepEqual(d.parameters[key], p.parameters[key], `description parameter ${key} matches parameters.json`);
    assert.ok(key in d.limits, `description limits includes ${key}`);
  }

  const readme = readFileSync(DIR + 'README.md', 'utf8');
  assert.match(readme, /54 s/);
  assert.match(readme, /walk-corner-backward-return/);
  assert.doesNotMatch(readme, /identical[- ]trials?|trial_policy|run_rule|"count"\s*:/i);
  assert.doesNotMatch(JSON.stringify(p), /"count"|trial_policy|run_rule|identical trials|repeatability/);
  assert.doesNotMatch(JSON.stringify(d), /"count"|trial_policy|run_rule|identical trials|repeatability/);
});

test('walk-corner-backward-return: scenario regions lie inside hallway-corner corridor and are disjoint', () => {
  const p = json(DIR + 'parameters.json');
  const world = json(WORLD_PATH);
  const worldCorner = world.places.find(x => x.name === 'corner');
  assert.deepEqual(p.regions.corner, { x: worldCorner.x, y: worldCorner.y });

  for (const [name, region] of Object.entries(p.regions)) {
    assert.ok(region.x[0] < region.x[1], `${name} x bounds`);
    assert.ok(region.y[0] < region.y[1], `${name} y bounds`);
    for (const x of region.x) {
      for (const y of region.y) {
        assert.ok(insideCorridor(x, y), `${name} corner (${x}, ${y}) inside walkable corridor`);
      }
    }
  }
  const inside = (reg, pt) => reg.x[0] < pt[0] && pt[0] < reg.x[1] && reg.y[0] < pt[1] && pt[1] < reg.y[1];
  const spawnWest = world.places.find(x => x.name === 'spawn-west').position;
  const spawnNorth = world.places.find(x => x.name === 'spawn-north').position;
  assert.ok(inside(p.regions['return-region'], spawnWest));
  assert.ok(inside(p.regions['far-region'], spawnNorth));
  assert.ok(p.regions['return-region'].x[1] < p.regions.corner.x[0], 'return-region and corner must be disjoint');
  assert.ok(p.regions.corner.y[1] < p.regions['far-region'].y[0], 'corner and far-region must be disjoint');
});

test('walk-corner-backward-return: parameter cases resolve and negative mutations fail', () => {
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
  badRegion.regions['far-region'].y = [3.0, 1.5];
  assert.ok(referenceErrors(badRegion).some(e => e.includes('invalid axis-aligned bounds')));

  const missingRegion = structuredClone(p);
  missingRegion.phases[0].region = 'nowhere';
  assert.ok(referenceErrors(missingRegion).some(e => e.includes('names no region: nowhere')));

  const missingHeadingLimit = structuredClone(p);
  missingHeadingLimit.phases[3].heading_tolerance_limit = 'missing_heading_tol';
  assert.ok(referenceErrors(missingHeadingLimit).some(e => e.includes('names no limit: missing_heading_tol')));

  const dupPhase = structuredClone(p);
  dupPhase.phases[1].id = 'outbound-corner';
  assert.ok(referenceErrors(dupPhase).some(e => e.includes('id is duplicated: outbound-corner')));

  const missingPhase = structuredClone(p);
  missingPhase.checks[1].phase = 'nope';
  assert.ok(referenceErrors(missingPhase).some(e => e.includes('names no phase: nope')));

  const paramValidate = compile('specs/scenarios/scenario-parameters-v0.2.schema.json');
  const withTrials = structuredClone(p);
  withTrials.parameters.trials = { count: 1 };
  assert.equal(paramValidate(withTrials), false);
});

test('walk-corner-backward-return: Gherkin parses cleanly with no numeric literals', () => {
  const path = DIR + 'walk-corner-backward-return.feature';
  const text = readFileSync(path, 'utf8');
  const messages = generateMessages(
    text, path, SourceMediaType.TEXT_X_CUCUMBER_GHERKIN_PLAIN,
    { includeSource: false, includeGherkinDocument: true, includePickles: true, newId: IdGenerator.incrementing() },
  );
  const errors = messages.filter(m => m.parseError);
  assert.deepEqual(errors, []);
  const pickles = messages.filter(m => m.pickle).map(m => m.pickle);
  assert.ok(pickles.length >= 16);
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
