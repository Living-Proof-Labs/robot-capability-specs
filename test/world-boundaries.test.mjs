// SPDX-License-Identifier: Apache-2.0
// Trial boundaries, world contract revision 0.5.0 (livingproof-verifier#73).
// Errors are asserted by schema keyword and instance path, or by rule code and subject.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { boundaryErrors, boundaryCrossing, insideBoundary, layoutErrors, traversalErrors } from '../tooling/world-layout.mjs';

const json = p => JSON.parse(readFileSync(p, 'utf8'));
const validate = new Ajv2020({ allErrors: true, strict: true, strictRequired: false })
  .compile(json('specs/worlds/world-boundaries.schema.json'));
const OPEN = json('test/fixtures/worlds/hallway-open-bounded.json');
const CORNER = json('test/fixtures/worlds/hallway-corner-bounded.json');
const OPEN_ENDS = ['entrance', 'exit'];
const cornerEnds = w => w.traversals.flatMap(t => [t.from, t.finish]);
const edge = (w, name) => w.boundaries.edges.find(e => e.name === name);
const place = (w, name) => w.places.find(p => p.name === name);
const keywords = w => (validate(w) ? [] : validate.errors.map(e => [e.keyword, e.instancePath]));

test('the bounded open hallway and corner conform to the boundaries contract', () => {
  for (const [world, ends] of [[OPEN, OPEN_ENDS], [CORNER, cornerEnds(CORNER)]]) {
    assert.deepEqual(keywords(world), []);
    assert.deepEqual(boundaryErrors(world, ends), []);
  }
  assert.deepEqual(layoutErrors(OPEN, { route: 'passage-centreline' }), []);
  assert.deepEqual(traversalErrors(CORNER), []);
});

test('a world without boundaries is refused', () => {
  const w = structuredClone(OPEN);
  delete w.boundaries;
  assert.equal(validate(w), false);
  assert.deepEqual(validate.errors.map(e => [e.keyword, e.instancePath, e.params.missingProperty]), [['required', '', 'boundaries']]);
});

const malformed = [
  [b => { b.edges[0].kind = 'door'; }, 'enum', '/boundaries/edges/0/kind'],
  [b => { b.edges[0].height = 1; }, 'additionalProperties', '/boundaries/edges/0'],
  [b => { delete b.edges[0].kind; }, 'required', '/boundaries/edges/0'],
  [b => { b.edges[0].name = 'Exit'; }, 'pattern', '/boundaries/edges/0/name'],
  [b => { b.vertices[0].push(0); }, 'maxItems', '/boundaries/vertices/0'],
  [b => { b.vertices = b.vertices.slice(0, 2); }, 'minItems', '/boundaries/vertices'],
  [b => { b.ceiling = 2.5; }, 'additionalProperties', '/boundaries'],
  [b => { delete b.edges; }, 'required', '/boundaries'],
];
for (const [change, keyword, path] of malformed) {
  test('a malformed boundary is refused: ' + keyword + ' at ' + path, () => {
    const w = structuredClone(OPEN);
    change(w.boundaries);
    assert.ok(keywords(w).some(([k, p]) => k === keyword && p === path), JSON.stringify(keywords(w)));
  });
}

const shrunk = [[-2.4, -0.75], [3, -0.75], [3, 0.75], [-2.4, 0.75]];
const inconsistent = [
  [w => { w.boundaries.vertices.reverse(); }, 'not-counterclockwise', 'vertices'],
  [w => { w.boundaries.edges.pop(); }, 'edge-count', 'edges'],
  [w => { edge(w, 'wall-left').name = 'wall-right'; }, 'duplicate-name', 'edges'],
  [w => { w.boundaries.vertices = [[-3, -0.75], [3, 0.75], [3, -0.75], [-3, 0.75]]; }, 'self-intersecting', 'wall-right/wall-left'],
  [w => { w.boundaries.vertices[1] = [-3, -0.75]; }, 'zero-length-edge', 'vertices'],
  [w => { edge(w, 'exit').kind = 'wall'; }, 'wall-edge-off-wall', 'exit'],
  [w => { edge(w, 'wall-left').kind = 'floor-edge'; }, 'floor-edge-off-floor', 'wall-left'],
  [w => { edge(w, 'exit').name = 'far-end'; }, 'missing-endpoint-edge', 'exit'],
  [w => { place(w, 'exit').points = [[3, -0.5, 0], [3, 0.5, 0]]; }, 'floor-edge-off-segment', 'exit'],
  [w => { w.boundaries.vertices = shrunk; }, 'spawn-outside', 'spawn-entrance'],
  [w => { w.boundaries.vertices = shrunk; }, 'route-outside', 'passage-centreline'],
];
for (const [change, rule, subject] of inconsistent) {
  test('a boundary inconsistent with the world is refused: ' + rule, () => {
    const w = structuredClone(OPEN);
    change(w);
    assert.ok(boundaryErrors(w, OPEN_ENDS).some(e => e.rule === rule && e.subject === subject), JSON.stringify(boundaryErrors(w, OPEN_ENDS)));
  });
}

test('every traversal endpoint needs its own floor-edge', () => {
  for (const name of ['end-west', 'end-north']) {
    const w = structuredClone(CORNER);
    edge(w, name).name = 'opening';
    assert.ok(boundaryErrors(w, cornerEnds(w)).some(e => e.rule === 'missing-endpoint-edge' && e.subject === name));
  }
});

test('a wall edge cutting across open floor is refused', () => {
  const w = structuredClone(CORNER);
  w.boundaries.vertices = [[-3, -0.75], [0.75, -0.75], [0.75, 3], [-0.75, 3], [-3, 0.75]];
  w.boundaries.edges = w.boundaries.edges.filter(e => e.name !== 'wall-inner-first');
  assert.ok(boundaryErrors(w, cornerEnds(w)).some(e => e.rule === 'wall-edge-off-wall' && e.subject === 'wall-inner-second'));
});

test('a wall edge with a small opening in its wall is refused wherever the opening is', () => {
  // wall-outer-first lies along y = -0.75 from x = -3 to 0.75 on a box spanning x -3 to 0.9.
  // Nine evenly spaced samples (the old check) land on wall either side of each opening below.
  const split = (from, to) => {
    const w = structuredClone(CORNER);
    const box = w.geometry.find(g => g.name === 'wall-outer-first');
    const left = { ...structuredClone(box), name: 'wall-outer-first-a', size: [from - -3, box.size[1], box.size[2]], centre: [(-3 + from) / 2, box.centre[1], box.centre[2]] };
    const right = { ...structuredClone(box), name: 'wall-outer-first-b', size: [0.9 - to, box.size[1], box.size[2]], centre: [(to + 0.9) / 2, box.centre[1], box.centre[2]] };
    w.geometry = w.geometry.filter(g => g !== box && g.name !== box.name).concat([left, right]);
    return boundaryErrors(w, cornerEnds(w)).filter(e => e.rule === 'wall-edge-off-wall').map(e => e.subject);
  };
  assert.deepEqual(split(-1.95, -1.64), ['wall-outer-first']); // 0.31 m, between samples
  assert.deepEqual(split(-0.3, 0.01), ['wall-outer-first']);
  assert.deepEqual(split(-3 + 0.2, -3 + 0.51), ['wall-outer-first']); // next to the start
  assert.deepEqual(split(0.4, 0.71), ['wall-outer-first']); // next to the end
  assert.deepEqual(split(-1.0, -1.0 + 0.021), ['wall-outer-first']); // just over twice the tolerance
  // Boxes that touch or overlap, or leave less than twice the tolerance, still cover the edge.
  assert.deepEqual(split(-1.0, -1.0), []);
  assert.deepEqual(split(-1.0, -1.0 + 0.019), []);
  assert.deepEqual(split(-1.0, -1.2), []);
});

test('a floor edge that cuts a corner of its floor box is refused', () => {
  // The floor box spans x -3..3, y -0.9..0.9. The exit is moved to run from the y = -0.9 side to
  // the x = 3 side, cutting the corner at (3, -0.9).
  const floorErrors = (start, end) => {
    const w = structuredClone(OPEN);
    w.boundaries.vertices[1] = start;
    w.boundaries.vertices[2] = end;
    return boundaryErrors(w, OPEN_ENDS).filter(e => e.rule === 'floor-edge-off-floor').map(e => e.subject);
  };
  assert.deepEqual(floorErrors([2.982, -0.9], [3, -0.882]), ['exit']); // middle within tolerance of both sides
  assert.deepEqual(floorErrors([2.98, -0.9], [3, -0.88]), ['exit']);
  assert.deepEqual(floorErrors([2.5, -0.9], [3, -0.4]), ['exit']);
  // Along one side, out to the corner, or up to the tolerance off the side line, is accepted.
  assert.deepEqual(floorErrors([3, -0.9], [3, 0.75]), []);
  assert.deepEqual(floorErrors([3.009, -0.75], [2.991, 0.75]), []);
  assert.deepEqual(floorErrors([3.011, -0.75], [3, 0.75]), ['exit']);
});

test('a wall box that stops short of the end of its edge is refused', () => {
  const w = structuredClone(OPEN);
  const box = w.geometry.find(g => g.role === 'wall' && g.centre[1] < 0);
  box.size[0] -= 0.4;
  box.centre[0] -= 0.2;
  assert.ok(boundaryErrors(w, OPEN_ENDS).some(e => e.rule === 'wall-edge-off-wall' && e.subject === 'wall-right'));
});

test('a step names the edge it leaves through, and staying inside names none', () => {
  assert.equal(boundaryCrossing(OPEN, [2.9, 0, 0.7], [2.95, 0.1, 0.7]), null);
  assert.equal(boundaryCrossing(OPEN, [2.99, 0, 0.7], [3.01, 0, 0.7]), 'exit');
  assert.equal(boundaryCrossing(OPEN, [2.99, 0, 0.7], [3, 0, 0.7]), 'exit');
  assert.equal(boundaryCrossing(OPEN, [-2.99, 0, 0.7], [-3.01, 0, 0.7]), 'entrance');
  assert.equal(boundaryCrossing(OPEN, [0, 0.74, 0.7], [0, 0.76, 0.7]), 'wall-left');
  assert.equal(boundaryCrossing(CORNER, [0, 2.99, 0.7], [0, 3.02, 0.7]), 'end-north');
  assert.equal(boundaryCrossing(CORNER, [-2.99, 0, 0.7], [-3.02, 0, 0.7]), 'end-west');
  assert.equal(boundaryCrossing(CORNER, [-1, 0.7, 0.7], [-1, 0.8, 0.7]), 'wall-inner-first');
  assert.equal(insideBoundary(CORNER, [0, 2.5, 0]), true);
  assert.equal(insideBoundary(CORNER, [-1.5, 1.5, 0]), false);
});

test('a step ending on the vertex shared by the exit and a wall names the exit', () => {
  // [3, -0.75] ends wall-right (listed first) and starts exit.
  assert.equal(boundaryCrossing(OPEN, [2.9, -0.7, 0.7], [3, -0.75, 0.7], 'exit'), 'exit');
  // [3, 0.75] ends exit (listed first) and starts wall-left.
  assert.equal(boundaryCrossing(OPEN, [2.9, 0.7, 0.7], [3, 0.75, 0.7], 'exit'), 'exit');
  // A step that starts outside, ending on that vertex, also names the exit.
  assert.equal(boundaryCrossing(OPEN, [3.1, -0.8, 0.7], [3, -0.75, 0.7], 'exit'), 'exit');
  // A step passing through the shared vertex on its way out names the exit as well.
  assert.equal(boundaryCrossing(OPEN, [2.9, -0.7, 0.7], [3.1, -0.8, 0.7], 'exit'), 'exit');
  assert.equal(boundaryCrossing(OPEN, [2.9, -0.7, 0.7], [3.1, -0.8, 0.7]), 'wall-right');
  // A step that starts outside and meets no edge names the edge nearest its end; there the
  // vertex is nearest to both, and the exit (listed after wall-right) wins.
  assert.equal(boundaryCrossing(OPEN, [3.5, -1.1, 0.7], [3.3, -0.95, 0.7], 'exit'), 'exit');
  assert.equal(boundaryCrossing(OPEN, [3.5, -1.1, 0.7], [3.3, -0.95, 0.7]), 'wall-right');
  // Without an exit, the edge listed first wins.
  assert.equal(boundaryCrossing(OPEN, [2.9, -0.7, 0.7], [3, -0.75, 0.7]), 'wall-right');
});
