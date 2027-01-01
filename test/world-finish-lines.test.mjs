// SPDX-License-Identifier: Apache-2.0
// Supported finish lines, world contract revision 0.6.0 (livingproof-worlds#141).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { boundaryErrors, boundaryCrossing, layoutErrors, traversalErrors } from '../tooling/world-layout.mjs';

const json = p => JSON.parse(readFileSync(p, 'utf8'));
const validate = new Ajv2020({ allErrors: true, strict: true, strictRequired: false })
  .compile(json('specs/worlds/world-boundaries.schema.json'));
const OPEN = json('test/fixtures/worlds/hallway-open-bounded.json');
const CORNER = json('test/fixtures/worlds/hallway-corner-bounded.json');
const edge = (w, name) => w.boundaries.edges.find(e => e.name === name);
const floor = (w, name) => w.geometry.find(g => g.name === name);
const ends = w => w.traversals ? w.traversals.flatMap(t => [t.from, t.finish]) : ['entrance', 'exit'];
const refused = (w, rule, subject) => {
  const errors = boundaryErrors(w, ends(w));
  assert.ok(errors.some(e => e.rule === rule && e.subject === subject), JSON.stringify(errors));
};
function extend(f, axis, sign, distance) {
  f.centre[axis] += sign * distance / 2;
  f.size[axis] += distance;
}
function revise(w) {
  w.specification.world_contract_revision = '0.6.0';
  w.specification.document_revision = '0.6.0';
  return w;
}
function supportedCorner(distance = 1) {
  const w = revise(structuredClone(CORNER));
  extend(floor(w, 'floor-first'), 0, -1, distance);
  extend(floor(w, 'floor-second'), 1, 1, distance);
  for (const name of ['end-west', 'end-north']) edge(w, name).kind = 'finish-line';
  return w;
}
function supportedOpen(exit = 1, entrance = 0) {
  const w = revise(structuredClone(OPEN));
  extend(w.geometry.find(g => g.role === 'floor'), 0, 1, exit);
  extend(w.geometry.find(g => g.role === 'floor'), 0, -1, entrance);
  edge(w, 'exit').kind = 'finish-line';
  return w;
}

test('both corner traversals accept finish lines with at least 1 m of floor beyond them', () => {
  for (const distance of [1, 1.5]) {
    const w = supportedCorner(distance);
    assert.equal(validate(w), true, JSON.stringify(validate.errors));
    assert.deepEqual(boundaryErrors(w, ends(w)), []);
    assert.deepEqual(traversalErrors(w), []);
  }
});

test('a layout 0.1 exit accepts a supported finish line', () => {
  const w = supportedOpen();
  assert.equal(validate(w), true, JSON.stringify(validate.errors));
  assert.deepEqual(boundaryErrors(w, ends(w)), []);
  assert.deepEqual(layoutErrors(w, { route: 'passage-centreline' }), []);
});

test('a finish line with a drop-off less than 1 m beyond it is refused', () => {
  for (const distance of [0, 0.5, 0.995, 0.999]) {
    const w = supportedCorner(distance);
    refused(w, 'finish-line-unsupported', 'end-west');
    refused(w, 'finish-line-unsupported', 'end-north');
    refused(supportedOpen(distance), 'finish-line-unsupported', 'exit');
  }
});

test('separate floor boxes beyond a finish line do not count as the same floor box', () => {
  const w = supportedCorner(0.5);
  w.geometry.push(
    { name: 'extra-west', type: 'box', role: 'floor', centre: [-3.75, 0, -0.05], size: [0.5, 1.8, 0.1] },
  );
  refused(w, 'finish-line-unsupported', 'end-west');
});

test('support must cover the whole width on level floor', () => {
  const narrow = supportedCorner();
  floor(narrow, 'floor-second').size[0] = 1.0;
  refused(narrow, 'finish-line-unsupported', 'end-north');

  const lowered = supportedCorner();
  floor(lowered, 'floor-second').centre[2] -= 0.1;
  refused(lowered, 'finish-line-unsupported', 'end-north');

  const other = supportedCorner();
  floor(other, 'floor-second').role = 'obstacle';
  refused(other, 'finish-line-unsupported', 'end-north');
});

test('finish lines must match their endpoint segments', () => {
  const w = supportedCorner();
  w.places.find(p => p.name === 'end-north').points[0][1] = 2.8;
  refused(w, 'finish-line-off-segment', 'end-north');
});

test('a finish line is allowed only for a layout 0.1 exit or a traversal finish', () => {
  const w = supportedOpen(1, 1);
  edge(w, 'entrance').kind = 'finish-line';
  refused(w, 'finish-line-not-finish', 'entrance');

  const oneWay = supportedCorner();
  oneWay.traversals = oneWay.traversals.filter(t => t.name === 'forward');
  refused(oneWay, 'finish-line-not-finish', 'end-west');
  assert.deepEqual(boundaryErrors(oneWay, ends(oneWay)).filter(e => e.subject === 'end-north'), []);

  const other = supportedCorner();
  edge(other, 'wall-inner-first').kind = 'finish-line';
  refused(other, 'finish-line-not-finish', 'wall-inner-first');
});

test('finish lines require contract revision 0.6.0 and historical worlds remain valid', () => {
  const w = supportedCorner();
  w.specification.world_contract_revision = '0.5.0';
  refused(w, 'finish-line-revision', 'end-north');
  delete w.specification;
  refused(w, 'finish-line-revision', 'end-west');

  for (const old of [OPEN, CORNER]) {
    assert.equal(validate(old), true, JSON.stringify(validate.errors));
    assert.deepEqual(boundaryErrors(old, ends(old)), []);
    const upgraded = revise(structuredClone(old));
    assert.deepEqual(boundaryErrors(upgraded, ends(upgraded)), []);
  }
});

test('a floor-edge is still rejected when it cuts across the floor', () => {
  const w = supportedCorner();
  edge(w, 'end-north').kind = 'floor-edge';
  refused(w, 'floor-edge-off-floor', 'end-north');
});

test('crossing a supported finish line still ends the trial at that line', () => {
  const w = supportedCorner();
  assert.equal(boundaryCrossing(w, [0, 2.99], [0, 2.999], 'end-north'), null);
  assert.equal(boundaryCrossing(w, [0, 2.99], [0, 3], 'end-north'), 'end-north');
  assert.equal(boundaryCrossing(w, [-2.99, 0], [-3.01, 0], 'end-west'), 'end-west');
  assert.equal(boundaryCrossing(w, [0.7, 2], [0.8, 2], 'end-north'), 'wall-outer-second');
});
