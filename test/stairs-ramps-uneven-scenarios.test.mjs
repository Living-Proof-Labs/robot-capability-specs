// SPDX-License-Identifier: Apache-2.0
// Catalog conformance for Phase B stairs, ramps, and uneven floor scenarios (specs #224).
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
  { id: 'climb-stairs-straight', world: 'stairs-straight', ver: '0.2.0', routeLen: 5.5, timeLimit: 49, endpoints: ['end-bottom', 'end-top'], extraCheck: 'landing-reached' },
  { id: 'descend-stairs-straight', world: 'stairs-straight', ver: '0.2.0', routeLen: 5.5, timeLimit: 49, endpoints: ['end-bottom', 'end-top'], extraCheck: null },
  { id: 'walk-ramp-ada-incline', world: 'ramp-ada', ver: '0.2.0', routeLen: 7.5, timeLimit: 65, endpoints: ['end-bottom', 'end-top'], extraCheck: 'landing-reached' },
  { id: 'walk-ramp-ada-decline', world: 'ramp-ada', ver: '0.2.0', routeLen: 7.5, timeLimit: 65, endpoints: ['end-bottom', 'end-top'], extraCheck: null },
  { id: 'walk-ramp-industrial-incline', world: 'ramp-industrial', ver: '0.2.0', routeLen: 7.5, timeLimit: 65, endpoints: ['end-bottom', 'end-top'], extraCheck: 'landing-reached' },
  { id: 'hold-ramp-industrial-slope', world: 'ramp-industrial', ver: '0.2.0', routeLen: 7.5, timeLimit: 70, endpoints: ['end-bottom', 'end-top'], extraCheck: 'slope-held', holdTime: 5 },
  { id: 'walk-floor-uneven', world: 'floor-uneven', ver: '0.2.0', routeLen: 5.5, timeLimit: 49, endpoints: ['entrance', 'exit'], extraCheck: 'debris-contact' },
];

for (const s of SCENARIOS) {
  const DIR = `specs/scenarios/${s.id}/`;
  const WORLD_PATH = `test/fixtures/worlds/${s.world}-${s.ver}.world.json`;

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
    assert.equal(d.world.id, s.world);
    assert.equal(d.world.content_version, s.ver);
    assert.ok(!d.mission.description.includes(`${s.world} 0.1.0`), `${s.id} mission description cites stale world version`);
    assert.ok(d.mission.description.includes(`${s.world} ${s.ver}`), `${s.id} mission description missing ${s.world} ${s.ver}`);
    assert.equal('command' in p, false);
    assert.equal(source.sha256, digest(WORLD_PATH));
    assert.equal(source.fixture, WORLD_PATH);
    assert.equal(source.manifest_sha256, digest(`test/fixtures/worlds/${s.world}-${s.ver}.release.json`));
    assert.equal(world.format, 'livingproof-world/0.4');
    assert.deepEqual(boundaryErrors(world, s.endpoints), []);
    assert.ok(Math.abs(routeLength(world, p.places) - s.routeLen) < 1e-12, `routeLength ${routeLength(world, p.places)} !== ${s.routeLen}`);

    assert.deepEqual(d.mission.success_criteria.map(c => c.evaluator).sort(), p.checks.map(c => c.evaluator).sort());

    const readme = readFileSync(DIR + 'README.md', 'utf8');
    assert.match(readme, /Real-world situation:/);
    assert.match(readme, new RegExp(`${s.timeLimit} s`));
    assert.match(readme, new RegExp(s.id));
    for (const check of p.checks) assert.ok(readme.includes(`\`${check.evaluator}\``), `README missing ${check.evaluator}`);
    assert.doesNotMatch(readme, /identical[- ]trials?|trial_policy|run_rule|"count"\s*:/i);
  });

  test(`${s.id}: checks declare the right evaluators and parameter cases resolve`, () => {
    const p = json(DIR + 'parameters.json');
    const cases = json(DIR + 'parameter-cases.json');
    const byId = Object.fromEntries(p.checks.map(c => [c.evaluator, c]));
    for (const e of ['hallway-exit-reached', 'hallway-lateral-limit', 'hallway-wall-contact', 'hallway-fall']) {
      assert.ok(e in byId, e);
    }
    if (s.extraCheck) assert.ok(s.extraCheck in byId, s.extraCheck);
    if (s.holdTime !== undefined) {
      assert.equal(p.parameters.hold_time.value, s.holdTime);
      assert.deepEqual(byId['slope-held'], {
        evaluator: 'slope-held',
        measure: 'slope-hold',
        fail_when: 'less-than-limit',
        target: 'ramp-industrial',
        limit: 'hold_time',
      });
    }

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
  });

  test(`${s.id}: Gherkin feature parses cleanly`, () => {
    const path = DIR + `${s.id}.feature`;
    const messages = generateMessages(readFileSync(path, 'utf8'), path, SourceMediaType.TEXT_X_CUCUMBER_GHERKIN_PLAIN, {
      includeSource: false, includeGherkinDocument: true, includePickles: true, newId: IdGenerator.incrementing(),
    });
    const errors = messages.filter(m => m.parseError);
    assert.deepEqual(errors, []);
    const pickles = messages.filter(m => m.pickle);
    assert.ok(pickles.length > 0);
  });
}
