// SPDX-License-Identifier: Apache-2.0
// Catalog conformance for the doorway and threshold scenarios (specs #222).
// Does not establish robot support or PASS.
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
const compile = p => new Ajv2020({ allErrors: true, strict: true, strictRequired: false }).compile(json(p));
const isError = e => e instanceof ScenarioParameterError && e.status === 'ERROR';

const SCENARIOS = [
  { id: 'walk-hallway-coaming-step-over', world: '0.10.0', sill: { name: 'coaming', role: 'coaming', height: 0.30, span: 1.5 }, jambs: null },
  { id: 'walk-hallway-threshold-5cm', world: '0.11.0', sill: { name: 'threshold', role: 'threshold', height: 0.05, span: 1.5 }, jambs: null },
  { id: 'walk-hallway-threshold-15cm', world: '0.12.0', sill: { name: 'threshold', role: 'threshold', height: 0.15, span: 1.5 }, jambs: null },
  { id: 'walk-hallway-doorway-90cm', world: '0.13.0', sill: null, jambs: 0.9 },
  { id: 'walk-hallway-doorway-80cm', world: '0.14.0', sill: null, jambs: 0.8 },
  { id: 'walk-hallway-watertight-doorway', world: '0.15.0', sill: { name: 'coaming', role: 'coaming', height: 0.30, span: 0.8 }, jambs: 0.8 },
];
const BASE = json('test/fixtures/worlds/hallway-open-0.9.0.world.json');
const near = (a, b) => Math.abs(a - b) < 1e-9;

for (const s of SCENARIOS) {
  const DIR = `specs/scenarios/${s.id}/`;
  const WORLD_PATH = `test/fixtures/worlds/hallway-open-${s.world}.world.json`;

  test(`${s.id}: schemas validate, references resolve and world provenance matches the pinned fixture`, () => {
    const paramValidate = compile('specs/scenarios/scenario-parameters.schema.json');
    const descValidate = compile('specs/scenarios/scenario-description.schema.json');
    const p = json(DIR + 'parameters.json');
    const d = json(DIR + 'description.json');
    const source = json(DIR + 'world-source.json');
    const world = json(WORLD_PATH);

    assert.ok(paramValidate(p), JSON.stringify(paramValidate.errors));
    assert.ok(descValidate(d), JSON.stringify(descValidate.errors));
    assert.deepEqual(referenceErrors(p), []);
    assert.deepEqual(p.scenario, { id: s.id, revision: '0.2.0' });
    assert.deepEqual(p.scenario, d.scenario);
    assert.deepEqual(p.world, { id: world.id, content_version: world.content_version });
    assert.equal(d.world.content_version, s.world);
    assert.equal('command' in p, false);
    assert.equal(source.sha256, digest(WORLD_PATH));
    assert.equal(source.fixture, WORLD_PATH);
    assert.equal(source.manifest_sha256, digest(`test/fixtures/worlds/hallway-open-${s.world}.release.json`));
    assert.equal(world.format, 'livingproof-world/0.4');
    assert.deepEqual(boundaryErrors(world, ['entrance', 'exit']), []);
    assert.equal(routeLength(world, p.places), 5.5);

    // Each description success criterion names a declared check, and vice versa.
    assert.deepEqual(d.mission.success_criteria.map(c => c.evaluator).sort(), p.checks.map(c => c.evaluator).sort());

    const readme = readFileSync(DIR + 'README.md', 'utf8');
    assert.match(readme, /Real-world situation:/);
    assert.match(readme, /49 s/);
    assert.match(readme, new RegExp(s.id));
    for (const check of p.checks) assert.ok(readme.includes(`\`${check.evaluator}\``), `README missing ${check.evaluator}`);
    assert.doesNotMatch(readme, /identical[- ]trials?|trial_policy|run_rule|"count"\s*:/i);
  });

  test(`${s.id}: hallway-open ${s.world} keeps the 0.9.0 hallway and adds only its own single feature`, () => {
    const world = json(WORLD_PATH);
    const base = new Map(BASE.geometry.map(g => [g.name, g]));
    for (const [name, g] of base) assert.deepEqual(world.geometry.find(x => x.name === name), g, `${name} unchanged`);
    assert.deepEqual(world.boundaries, BASE.boundaries);
    assert.deepEqual(world.dimensions.clear_width, BASE.dimensions.clear_width);
    const basePlaces = BASE.places.filter(p => p.name !== 'spawn-centre');
    assert.deepEqual(world.places, basePlaces);

    const added = world.geometry.filter(g => !base.has(g.name));
    const expected = [];
    if (s.jambs !== null) expected.push('jamb-left', 'jamb-right');
    if (s.sill) expected.push(s.sill.name);
    assert.deepEqual(added.map(g => g.name).sort(), expected.sort(), 'single-focus: only this scenario feature is added');

    if (s.sill) {
      const g = added.find(x => x.name === s.sill.name);
      assert.equal(g.role, s.sill.role);
      assert.ok(near(g.size[2], s.sill.height) && near(g.centre[2] - g.size[2] / 2, 0), 'sill height, standing on the floor');
      assert.ok(near(g.size[0], 0.10), 'sill 0.10 m thick');
      assert.ok(near(g.size[1], s.sill.span) && near(g.centre[1], 0));
      assert.ok(near(g.centre[0], 0));
    }
    if (s.jambs !== null) {
      const left = added.find(x => x.name === 'jamb-left');
      const right = added.find(x => x.name === 'jamb-right');
      for (const j of [left, right]) {
        assert.equal(j.role, 'obstacle');
        assert.ok(near(j.size[0], 0.15) && near(j.centre[0], 0));
        assert.ok(j.centre[2] + j.size[2] / 2 < world.dimensions.wall_height);
        assert.ok(near(j.centre[2] - j.size[2] / 2, 0));
      }
      const gap = (left.centre[1] - left.size[1] / 2) - (right.centre[1] + right.size[1] / 2);
      assert.ok(near(gap, s.jambs), `clear jamb gap ${gap}`);
      assert.ok(near(left.centre[1] + left.size[1] / 2, 0.75) && near(right.centre[1] - right.size[1] / 2, -0.75), 'jambs reach the side walls');
      const p = json(DIR + 'parameters.json');
      assert.equal(p.parameters.doorway_clear_width.value, s.jambs);
      assert.deepEqual(p.preconditions.fits_width.condition.args[1], { parameter: 'doorway_clear_width' });
    }
  });

  test(`${s.id}: checks name the terrain evaluators for its feature`, () => {
    const p = json(DIR + 'parameters.json');
    const byId = Object.fromEntries(p.checks.map(c => [c.evaluator, c]));
    if (s.sill) {
      assert.deepEqual(byId['sill-crossed'], { evaluator: 'sill-crossed', measure: 'threshold-crossing', fail_when: 'absent', target: s.sill.name, direction: '+x' });
      assert.deepEqual(byId['sill-contact'], { evaluator: 'sill-contact', measure: 'hazard-contacts', fail_when: 'not-empty', target: s.sill.name });
    } else {
      assert.equal('sill-crossed' in byId, false);
    }
    if (s.jambs !== null) {
      assert.deepEqual(byId['doorway-jamb-contact'], { evaluator: 'doorway-jamb-contact', measure: 'hazard-contacts', fail_when: 'not-empty', target: 'obstacle' });
    } else {
      assert.equal('doorway-jamb-contact' in byId, false);
    }
    for (const e of ['hallway-exit-reached', 'hallway-lateral-limit', 'hallway-wall-contact', 'hallway-fall']) assert.ok(e in byId, e);
  });

  test(`${s.id}: parameter cases resolve and negative mutations fail`, () => {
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
    const paramValidate = compile('specs/scenarios/scenario-parameters.schema.json');
    const badMeasure = structuredClone(p);
    badMeasure.checks[0].measure = 'terrain-unknown';
    assert.equal(paramValidate(badMeasure), false);
    const badDirection = structuredClone(p);
    badDirection.checks[0].direction = '+z';
    assert.equal(paramValidate(badDirection), false);
    const badLimit = structuredClone(p);
    badLimit.checks[0].limit = 'nope';
    assert.ok(referenceErrors(badLimit).some(e => e.includes('names no limit: nope')));
  });

  test(`${s.id}: Gherkin parses cleanly with no numeric literals`, () => {
    const path = DIR + `${s.id}.feature`;
    const text = readFileSync(path, 'utf8');
    const messages = generateMessages(
      text, path, SourceMediaType.TEXT_X_CUCUMBER_GHERKIN_PLAIN,
      { includeSource: false, includeGherkinDocument: true, includePickles: true, newId: IdGenerator.incrementing() },
    );
    assert.deepEqual(messages.filter(m => m.parseError), []);
    const pickles = messages.filter(m => m.pickle).map(m => m.pickle);
    assert.ok(pickles.length >= 8);
    for (const pickle of pickles) {
      for (const step of pickle.steps) {
        assert.doesNotMatch(step.text, /\b\d+(?:\.\d+)?\b/, `numeric literal in step: ${step.text}`);
      }
    }
    for (const check of json(DIR + 'parameters.json').checks) {
      assert.ok(text.includes(check.evaluator), `feature missing evaluator ${check.evaluator}`);
    }
  });
}

test('existing hallway-open fixtures 0.1.0 and 0.2.0 are unchanged released worlds', () => {
  assert.equal(digest('test/fixtures/worlds/hallway-open-0.2.0.world.json'), 'fe8c81dc891c91f5793529eccd4604e18dc3fdd817293416287e133bb8a7db61');
});
