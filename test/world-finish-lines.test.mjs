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

const ELEVATED_WORLDS = ['ramp-ada', 'ramp-industrial', 'stairs-straight'];

function supportedElevated(name, landingExt = 1, floorExt = 1) {
  const w = revise(structuredClone(json(`test/fixtures/worlds/${name}-0.1.0.world.json`)));
  extend(floor(w, 'floor'), 0, 1, floorExt);
  extend(floor(w, 'floor'), 0, -1, floorExt);
  extend(floor(w, 'landing-top'), 0, 1, landingExt);
  for (const edgeName of ['end-bottom', 'end-top']) edge(w, edgeName).kind = 'finish-line';
  return w;
}

test('elevated 0.4 finish lines accept a single level step landing extending at least 1 m', () => {
  for (const name of ELEVATED_WORLDS) {
    for (const distance of [1, 1.5]) {
      const w = supportedElevated(name, distance, distance);
      assert.equal(validate(w), true, JSON.stringify(validate.errors));
      assert.deepEqual(boundaryErrors(w, ends(w)), [], `${name} at ${distance}`);
    }
    // Historical 0.5.0 fixtures remain valid unchanged.
    const old = json(`test/fixtures/worlds/${name}-0.1.0.world.json`);
    assert.equal(validate(old), true, JSON.stringify(validate.errors));
    assert.deepEqual(boundaryErrors(old, ends(old)), [], `${name} 0.5.0`);
  }
  // Elevation agreement within the 1 mm surface tolerance (ramp-height rounding) is accepted.
  const rounded = supportedElevated('ramp-ada');
  floor(rounded, 'landing-top').size[2] += 0.0005;
  floor(rounded, 'landing-top').centre[2] += 0.00025;
  assert.deepEqual(boundaryErrors(rounded, ends(rounded)), []);
});

test('elevated finish lines refuse floor-only, short, narrow, or missing floor extensions', () => {
  for (const name of ELEVATED_WORLDS) {
    for (const landingExt of [0, 0.5, 0.995, 0.999]) {
      refused(supportedElevated(name, landingExt, 1), 'finish-line-unsupported', 'end-top');
    }
    const narrow = supportedElevated(name);
    floor(narrow, 'landing-top').size[1] = 1.0;
    refused(narrow, 'finish-line-unsupported', 'end-top');

    const shortFloor = supportedElevated(name, 1, 0.5);
    refused(shortFloor, 'finish-line-unsupported', 'end-top');
  }
});

test('elevated finish lines refuse lowered, raised, floating, invalid-thickness, or wrong-role landings', () => {
  for (const name of ELEVATED_WORLDS) {
    for (const dz of [-0.01, -0.002, 0.002, 0.01]) {
      const shifted = supportedElevated(name);
      floor(shifted, 'landing-top').size[2] += dz;
      floor(shifted, 'landing-top').centre[2] += dz / 2;
      refused(shifted, 'finish-line-unsupported', 'end-top');
    }
    for (const role of ['obstacle', 'ramp', 'floor']) {
      const wrongRole = supportedElevated(name);
      floor(wrongRole, 'landing-top').role = role;
      refused(wrongRole, 'finish-line-unsupported', 'end-top');
    }
  }

  // Invalid step thickness or floating step box whose top matches the segment is still refused.
  const targetZ = 0.68;
  for (const [centreZ, sizeZ] of [[targetZ - 0.05, 0.1], [targetZ, 0], [targetZ + 0.1, -0.2]]) {
    const badStep = supportedElevated('stairs-straight');
    const landing = floor(badStep, 'landing-top');
    landing.centre[2] = centreZ;
    landing.size[2] = sizeZ;
    refused(badStep, 'finish-line-unsupported', 'end-top');
  }
});

test('separate adjoining step boxes do not combine to support an elevated finish line', () => {
  const split = supportedElevated('stairs-straight', 0.5, 1);
  // stairs-straight landing-top spans x = [0.42, 3.5] after +0.5 m; add a separate step for [3.5, 4.0].
  split.geometry.push({
    name: 'landing-ext',
    type: 'box',
    role: 'step',
    centre: [3.75, 0, 0.34],
    size: [0.5, 1.5, 0.68],
  });
  refused(split, 'finish-line-unsupported', 'end-top');
});

test('elevated finish lines refuse tilted landings, tilted segments, non-box steps, and invalid z', () => {
  const tiltedMutations = [
    g => { g.pitch_deg = 5; },
    g => { g.roll_deg = 5; },
    g => { g.yaw_deg = 45; },
    g => { g.pitch_deg = '5'; },
    g => { g.pitch_deg = Number.NaN; },
    g => { g.axis = 'x'; g.pitch_deg = 0; },
    g => { g.rotation = [0, 0.1, 0]; },
    g => { g.quaternion = [0, 0, 0, 1]; },
    g => { g.matrix = [1, 0, 0, 0]; },
    g => { g.transform = { rotation: [0, 0, 0] }; },
    g => { g.type = 'steps'; },
  ];
  for (const mutate of tiltedMutations) {
    const w = supportedElevated('ramp-ada');
    mutate(floor(w, 'landing-top'));
    refused(w, 'finish-line-unsupported', 'end-top');
  }

  // Ground-level finish lines also reject tilted or rotated floor boxes.
  const tiltedFloor = supportedOpen();
  floor(tiltedFloor, 'floor').pitch_deg = 5;
  refused(tiltedFloor, 'finish-line-unsupported', 'exit');

  // Mixed-z (tilted) finish segment exceeding 1 mm spread is rejected.
  const mixed = supportedElevated('stairs-straight');
  mixed.places.find(p => p.name === 'end-top').points[0][2] = 0.65;
  refused(mixed, 'finish-line-unsupported', 'end-top');

  // Order-independent check: every segment point/reference must be within 1 mm of the step top.
  for (const [z0, z1] of [[0.5, 0.5008], [0.5008, 0.5]]) {
    const w = supportedElevated('stairs-straight');
    const landing = floor(w, 'landing-top');
    landing.size[2] = 0.4992;
    landing.centre[2] = 0.4992 / 2;
    const topPlace = w.places.find(p => p.name === 'end-top');
    topPlace.points[0][2] = z0;
    topPlace.points[1][2] = z1;
    topPlace.reference[2] = 0.5;
    refused(w, 'finish-line-unsupported', 'end-top');
  }

  // Sub-millimetre elevation without a matching step box is rejected.
  const tiny = supportedOpen();
  const exitPlace = tiny.places.find(p => p.name === 'exit');
  exitPlace.points[0][2] = 0.0005;
  exitPlace.points[1][2] = 0.0005;
  exitPlace.reference[2] = 0.0005;
  refused(tiny, 'finish-line-unsupported', 'exit');

  // All-NaN, all-2D, and missing-reference segments do not bypass validation or throw.
  const allNan = supportedElevated('stairs-straight');
  const nanPlace = allNan.places.find(p => p.name === 'end-top');
  nanPlace.points[0][2] = Number.NaN;
  nanPlace.points[1][2] = Number.NaN;
  nanPlace.reference[2] = Number.NaN;
  refused(allNan, 'finish-line-unsupported', 'end-top');

  const all2d = supportedOpen();
  const p2d = all2d.places.find(p => p.name === 'exit');
  p2d.points = p2d.points.map(([x, y]) => [x, y]);
  p2d.reference = p2d.reference.slice(0, 2);
  refused(all2d, 'finish-line-unsupported', 'exit');

  const noRef = supportedElevated('stairs-straight');
  delete noRef.places.find(p => p.name === 'end-top').reference;
  assert.deepEqual(boundaryErrors(noRef, ends(noRef)), []);

  // Negative elevation is rejected even if a step box sits at that height.
  const negative = supportedElevated('stairs-straight');
  const topPlace = negative.places.find(p => p.name === 'end-top');
  topPlace.points[0][2] = -0.05;
  topPlace.points[1][2] = -0.05;
  topPlace.reference[2] = -0.05;
  const landing = floor(negative, 'landing-top');
  landing.centre[2] = -0.1;
  landing.size[2] = 0.1;
  refused(negative, 'finish-line-unsupported', 'end-top');
});
