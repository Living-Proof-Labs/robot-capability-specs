// SPDX-License-Identifier: Apache-2.0
// Geometric rules of the world layout contract (specs/worlds/README.md, "Any layout")
// that JSON Schema cannot express, and the route measures a scenario reads from a world.
// Reference implementation for the catalog tests; consumers may implement the same rules.
// distanceToRoute and crossesExit are the place terms in
// specs/scenarios/scenario-parameters.schema.json and are checked by
// specs/scenarios/route-geometry-cases.json. The Python package implements the same two.
const EPS = 1e-9;
const SPAWN_CLEARANCE = 0.25; // m, every pose place from every wall

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
// Math.sqrt of the sum of squares, not Math.hypot, so Python's math.sqrt gives the same bits.
const len = a => Math.sqrt(a[0] * a[0] + a[1] * a[1]);

// Nearest point on segment a-b to p, in the floor plane: [distance, fraction along a-b].
function nearestOnLeg(p, a, b) {
  const ab = sub(b, a);
  const denom = dot(ab, ab);
  if (denom === 0) return [len(sub(p, a)), 0];
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / denom));
  return [len(sub(p, [a[0] + t * ab[0], a[1] + t * ab[1]])), t];
}

// Distance in the floor plane from point p to an axis-aligned box footprint (0 inside).
function pointToBox(p, box) {
  const dx = Math.max(Math.abs(p[0] - box.centre[0]) - box.size[0] / 2, 0);
  const dy = Math.max(Math.abs(p[1] - box.centre[1]) - box.size[1] / 2, 0);
  return Math.hypot(dx, dy);
}

function legsCross(a, b, c, d) {
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

// Distance in the floor plane from leg a-b to a box footprint.
function legToBox(a, b, box) {
  const [cx, cy] = box.centre, [hx, hy] = [box.size[0] / 2, box.size[1] / 2];
  const corners = [[cx - hx, cy - hy], [cx + hx, cy - hy], [cx + hx, cy + hy], [cx - hx, cy + hy]];
  if (pointToBox(a, box) === 0 || pointToBox(b, box) === 0) return 0;
  for (let i = 0; i < 4; i++) if (legsCross(a, b, corners[i], corners[(i + 1) % 4])) return 0;
  return Math.min(pointToBox(a, box), pointToBox(b, box), ...corners.map(c => nearestOnLeg(c, a, b)[0]));
}

export function routeLegs(route) {
  return route.points.slice(1).map((b, i) => [route.points[i], b]);
}

// Distance along the route from its first point to the point nearest p.
export function stationOf(route, p) {
  let best = [Infinity, 0], walked = 0;
  for (const [a, b] of routeLegs(route)) {
    const [dist, t] = nearestOnLeg(p, a, b);
    if (dist < best[0] - EPS) best = [dist, walked + t * len(sub(b, a))];
    walked += len(sub(b, a));
  }
  return { distance: best[0], station: best[1], length: walked };
}

// route_length: from the point on the route nearest the start pose to the route's last point,
// which the layout contract places at the exit reference point.
export function routeLength(world, { start, route }) {
  const places = Object.fromEntries(world.places.map(p => [p.name, p]));
  const s = stationOf(places[route], places[start].position);
  return s.length - s.station;
}

export function layoutErrors(world, { route: routeName, from = 'entrance', finish = 'exit', start = 'spawn-entrance' }) {
  const errors = [];
  const d = world.dimensions, tol = world.tolerances.distance_m, angTol = world.tolerances.angle_deg;
  const names = [...world.geometry, ...world.places].map(x => x.name);
  if (new Set(names).size !== names.length) return ['names: geometry and place names must be unique'];
  const walls = world.geometry.filter(g => g.role === 'wall');
  for (const g of world.geometry) {
    const [, , cz] = g.centre, [sx, sy, sz] = g.size;
    if (g.role === 'floor' && (Math.abs(cz + sz / 2) > EPS || Math.abs(sz - d.floor_thickness) > EPS)) {
      errors.push(`${g.name}: floor top must be z = 0 with thickness floor_thickness`);
    }
    if (g.role === 'wall') {
      if (Math.abs(cz - sz / 2) > EPS || Math.abs(sz - d.wall_height) > EPS) errors.push(`${g.name}: wall must rise from z = 0 to wall_height`);
      if (Math.abs(Math.min(sx, sy) - d.wall_thickness) > EPS) errors.push(`${g.name}: wall must be wall_thickness thick`);
    }
  }
  const boxes = world.geometry;
  for (let i = 0; i < boxes.length; i++) {
    for (const b of boxes.slice(i + 1)) {
      const a = boxes[i];
      const overlap = [0, 1, 2].map(k => Math.min(a.centre[k] + a.size[k] / 2, b.centre[k] + b.size[k] / 2) -
        Math.max(a.centre[k] - a.size[k] / 2, b.centre[k] - b.size[k] / 2));
      if (overlap.every(o => o > EPS)) errors.push(`${a.name} overlaps ${b.name}`);
    }
  }
  const places = Object.fromEntries(world.places.map(p => [p.name, p]));
  for (const name of [from, finish]) {
    const p = places[name];
    if (!p || p.type !== 'segment') { errors.push(`${name}: segment missing`); continue; }
    const [a, b] = p.points;
    if ([a, b, p.reference].some(q => Math.abs(q[2]) > EPS)) errors.push(`${name}: must lie on the floor, z = 0`);
    if (Math.abs(len(sub(b, a)) - d.clear_width) > EPS) errors.push(`${name}: must span the clear width`);
    if (len(sub(p.reference, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) > EPS) errors.push(`${name}: reference must be the midpoint`);
  }
  const route = places[routeName];
  if (!route || route.type !== 'polyline') return [...errors, `${routeName}: route polyline missing`];
  if (route.points.length < 2) return [...errors, `${routeName}: route needs at least 2 points`];
  if (route.points.some(q => Math.abs(q[2]) > EPS)) errors.push(`${routeName}: must lie on the floor, z = 0`);
  if (route.points.some((b, i) => route.points.slice(0, i).some(a => len(sub(b, a)) <= EPS))) return [...errors, `${routeName}: repeated point`];
  if (places[from]?.type === 'segment' && len(sub(route.points[0], places[from].reference)) > tol) errors.push(`${routeName}: must start at the ${from} reference`);
  if (places[finish]?.type === 'segment' && len(sub(route.points.at(-1), places[finish].reference)) > tol) errors.push(`${routeName}: must end at the ${finish} reference`);
  for (const w of walls) {
    for (const [a, b] of routeLegs(route)) {
      if (legToBox(a, b, w) < d.clear_width / 2 - tol) errors.push(`${routeName}: passes closer than clear_width / 2 to ${w.name}`);
    }
  }
  for (const p of world.places.filter(q => q.type === 'pose')) {
    if (Math.min(...walls.map(w => pointToBox(p.position, w))) < SPAWN_CLEARANCE - EPS) {
      errors.push(`${p.name}: closer than ${SPAWN_CLEARANCE} m to a wall`);
    }
  }
  const spawn = places[start];
  if (spawn) {
    const s = stationOf(route, spawn.position);
    if (s.distance > tol) errors.push(`${start}: must lie on ${routeName}`);
    // Facing: the direction of the route leg that holds the spawn point.
    let walked = 0;
    for (const [a, b] of routeLegs(route)) {
      const l = len(sub(b, a));
      if (s.station <= walked + l + EPS) {
        const heading = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
        const diff = Math.abs(((spawn.yaw_deg - heading) % 360 + 540) % 360 - 180);
        if (diff > angTol) errors.push(`${start}: must face along ${routeName}`);
        break;
      }
      walked += l;
    }
  }
  return errors;
}

const xy = p => [p[0], p[1]];

// Floor-plane distance from point to the route polyline. The first leg extends
// backward past the start and the last leg extends forward past the end, so a
// point just past the exit is measured sideways. One leg is that line in both
// directions. Interior ends are not extended, and middle legs stay finite.
export function distanceToRoute(points, point) {
  const route = points.map(xy), p = xy(point), legs = route.length - 1;
  if (legs < 1) throw new Error('route needs at least 2 points');
  let best = Infinity;
  for (let i = 0; i < legs; i++) {
    const a = route[i], b = route[i + 1], ab = sub(b, a), denom = dot(ab, ab);
    let dist;
    if (denom === 0) dist = len(sub(p, a));
    else {
      let t = dot(sub(p, a), ab) / denom;
      if (legs !== 1) {
        if (i === 0) t = Math.min(t, 1);
        else if (i === legs - 1) t = Math.max(t, 0);
        else t = Math.min(1, Math.max(0, t));
      }
      dist = len(sub(p, [a[0] + t * ab[0], a[1] + t * ab[1]]));
    }
    if (dist < best) best = dist;
  }
  return best;
}

// u below is the unit vector along the exit segment (perpendicular to the route's
// last leg). n is that last leg's direction. The exit line passes through the
// reference and is perpendicular to the last leg. A step crosses when p0 is
// strictly before the line and p1 is on or past it, and the second sample passes
// the lateral test |dot(p1 - ref, u)| <= half the segment length. The meeting
// point is not tested. A step that starts already on or past the line does not
// cross again. On hallway-open this is x >= 3 with |y| <= 0.75 at p1.
// exit is {points: [a, b], reference}.
export function crossesExit(p0, p1, points, exit) {
  if (points.length < 2) throw new Error('route needs at least 2 points');
  const leg = sub(xy(points.at(-1)), xy(points.at(-2)));
  if (dot(leg, leg) === 0) throw new Error('route last leg has zero length');
  const e0 = xy(exit.points[0]), e1 = xy(exit.points[1]), edge = sub(e1, e0), elen = len(edge);
  if (elen === 0) throw new Error('exit segment has zero length');
  const u = [edge[0] / elen, edge[1] / elen];
  const ref = exit.reference ? xy(exit.reference) : [(e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2];
  const n1 = [-u[1], u[0]], n2 = [u[1], -u[0]];
  const n = dot(n1, leg) > 0 ? n1 : n2;
  if (dot(n, leg) === 0) throw new Error("exit line is parallel to the route's last leg");
  const signed = q => dot(sub(xy(q), ref), n);
  const s0 = signed(p0), s1 = signed(p1);
  if (!(s0 < 0 && s1 >= 0)) return false;
  return Math.abs(dot(sub(xy(p1), ref), u)) <= elen / 2;
}

// Call after world-traversals.schema.json validation. No inferred/reversed routes.
export function traversalErrors(world) {
  const errors = [];
  const places = Object.fromEntries(world.places.map(p => [p.name, p]));
  const names = world.traversals.map(t => t.name);
  if (new Set(names).size !== names.length) errors.push('traversals: names must be unique');
  for (const t of world.traversals) {
    let missing = false;
    for (const [key, type] of Object.entries({from: 'segment', finish: 'segment', start: 'pose', route: 'polyline'})) {
      if (places[t[key]]?.type !== type) { errors.push(`${t.name}: ${key} must reference a ${type}: ${t[key]}`); missing = true; }
    }
    if (missing) continue;
    if (t.from === t.finish) errors.push(`${t.name}: endpoints must be distinct`);
    errors.push(...layoutErrors(world, t).map(e => `${t.name}: ${e}`));
    const route = places[t.route], spawn = places[t.start];
    if (routeLegs(route).some(([a,b]) => len(sub(b,a)) <= EPS)) continue;
    const firstLength = len(sub(route.points[1], route.points[0]));
    const station = stationOf(route, spawn.position).station;
    if (Math.abs(spawn.position[2]) > EPS || station <= EPS || station >= firstLength - EPS) {
      errors.push(`${t.name}: start must lie strictly inside the first route leg on the floor`);
    }
    for (const [endpoint, a, b] of [[t.from, route.points[0], route.points[1]], [t.finish, route.points.at(-2), route.points.at(-1)]]) {
      const edge = sub(places[endpoint].points[1], places[endpoint].points[0]), leg = sub(b,a);
      const deviation = Math.asin(Math.min(1, Math.abs(dot(edge,leg)) / (len(edge)*len(leg)))) * 180 / Math.PI;
      if (deviation > world.tolerances.angle_deg) errors.push(`${t.name}: ${endpoint} must be perpendicular to route`);
    }
  }
  return errors;
}


// Trial boundaries (specs/worlds/README.md, "Trial boundaries", revision 0.5.0).
// boundaries.vertices are [x, y] floor points. Edge i runs from vertices[i] to vertices[i + 1]
// (wrapping), counterclockwise seen from +z, so the region is on the left of every edge.
// A wall edge must lie on wall footprints along its whole length (distance_m tolerance): the
// parameter intervals where the edge is within tolerance of each wall box must together cover it.
// An opening wider than twice the tolerance is refused wherever it is; gaps up to
// COVERAGE_GAP_M are rounding. Distance along an edge to a box is convex, so each interval is
// found by a ternary search for the nearest point and two bisections.
const COVERAGE_GAP_M = 1e-6;

function boxDistance(p, box) {
  const dx = Math.max(Math.abs(p[0] - box.centre[0]) - box.size[0] / 2, 0);
  const dy = Math.max(Math.abs(p[1] - box.centre[1]) - box.size[1] / 2, 0);
  return Math.sqrt(dx * dx + dy * dy);
}

// [t0, t1] of the part of edge a-b within tol of box, or null.
function nearInterval(a, b, box, tol) {
  const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const d = t => boxDistance(at(t), box);
  let lo = 0, hi = 1;
  for (let i = 0; i < 100; i++) {
    const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
    if (d(m1) <= d(m2)) hi = m2; else lo = m1;
  }
  const best = (lo + hi) / 2;
  if (d(best) > tol) return null;
  const edgeEnd = (inside, outside) => {
    if (d(outside) <= tol) return outside;
    let i = inside, o = outside;
    for (let k = 0; k < 100; k++) { const mid = (i + o) / 2; if (d(mid) <= tol) i = mid; else o = mid; }
    return i;
  };
  return [edgeEnd(best, 0), edgeEnd(best, 1)];
}

// True when walls cover edge a-b end to end.
function wallCovers(a, b, walls, tol) {
  const length = len(sub(b, a)), gap = COVERAGE_GAP_M / length;
  const spans = walls.map(w => nearInterval(a, b, w, tol)).filter(Boolean).sort((p, q) => p[0] - q[0]);
  let reached = 0;
  for (const [t0, t1] of spans) {
    if (t0 > reached + gap) return false;
    reached = Math.max(reached, t1);
  }
  return reached >= 1 - gap;
}

export function boundaryEdges(world) {
  const vertices = world.boundaries.vertices.map(xy), n = vertices.length;
  return world.boundaries.edges.map((edge, i) => ({ ...edge, start: vertices[i], end: vertices[(i + 1) % n] }));
}

function onPolygon(p, vertices) {
  return vertices.some((v, i) => nearestOnLeg(xy(p), v, vertices[(i + 1) % vertices.length])[0] <= EPS);
}

// Strictly inside the region (even-odd rule); a point on an edge is not inside.
export function insideBoundary(world, point) {
  const vertices = world.boundaries.vertices.map(xy), p = xy(point);
  if (onPolygon(p, vertices)) return false;
  let inside = false;
  for (let i = 0; i < vertices.length; i++) {
    const [x0, y0] = vertices[i], [x1, y1] = vertices[(i + 1) % vertices.length];
    if ((y0 > p[1]) !== (y1 > p[1]) && p[0] < x0 + ((p[1] - y0) * (x1 - x0)) / (y1 - y0)) inside = !inside;
  }
  return inside;
}

// The edge a base step p0 -> p1 leaves the region through, or null while p1 is strictly inside.
// Reaching an edge counts as crossing it. When the step meets several edges, the first one
// along the step from p0 is the one crossed. A step ending on a shared vertex counts for the
// exit edge when exit (its name) is one of the two, otherwise for the edge listed first.
export function boundaryCrossing(world, p0, p1, exit = null) {
  if (insideBoundary(world, p1)) return null;
  const a = xy(p0), b = xy(p1), d = sub(b, a);
  let best = null;
  for (const edge of boundaryEdges(world)) {
    const e = sub(edge.end, edge.start), denom = d[0] * e[1] - d[1] * e[0];
    let t;
    if (Math.abs(denom) <= EPS) {
      if (nearestOnLeg(b, edge.start, edge.end)[0] > EPS) continue;
      t = 1;
    } else {
      const w = sub(edge.start, a);
      t = (w[0] * e[1] - w[1] * e[0]) / denom;
      const s = (w[0] * d[1] - w[1] * d[0]) / denom;
      if (t < -EPS || t > 1 + EPS || s < -EPS || s > 1 + EPS) continue;
    }
    // Ties (a step ending on a shared vertex) go to the exit edge, then to the edge listed first.
    if (best === null || t < best.t - EPS || (t <= best.t + EPS && edge.name === exit && best.name !== exit)) {
      best = { t: Math.min(t, best === null ? t : best.t), name: edge.name };
    }
  }
  if (best !== null) return best.name;
  // p0 was already outside: name the edge nearest p1.
  return boundaryEdges(world).reduce((m, edge) => {
    const dist = nearestOnLeg(b, edge.start, edge.end)[0];
    return m === null || dist < m.dist - EPS || (dist <= m.dist + EPS && edge.name === exit && m.name !== exit)
      ? { dist: m === null ? dist : Math.min(dist, m.dist), name: edge.name } : m;
  }, null).name;
}

function onBoxBorder(p, box, tol) {
  const dx = Math.abs(p[0] - box.centre[0]) - box.size[0] / 2;
  const dy = Math.abs(p[1] - box.centre[1]) - box.size[1] / 2;
  return dx <= tol && dy <= tol && (Math.abs(dx) <= tol || Math.abs(dy) <= tol);
}

// Both ends of a-b on the border of box and within tol of the same side line. The band around
// one side is convex, so the whole edge then lies on that side; an edge that cuts a corner
// (one end on each of two sides) is refused however short the cut is.
function onOneSide(a, b, box, tol) {
  if (!onBoxBorder(a, box, tol) || !onBoxBorder(b, box, tol)) return false;
  return [[0, 1], [0, -1], [1, 1], [1, -1]].some(([k, s]) => {
    const side = box.centre[k] + (s * box.size[k]) / 2;
    return Math.abs(a[k] - side) <= tol && Math.abs(b[k] - side) <= tol;
  });
}

// Revision 0.6.0: the whole finish line, swept 1.0 m along its outward normal, lies on one
// level floor box (and, for an elevated segment, one level step box at the segment's elevation).
// The swept region is convex, so containing its four corners contains it all.
const FINISH_LINE_SUPPORT_M = 1.0;
const SURFACE_TOL_M = 0.001; // 1 mm, matching livingproof-worlds/tools/validate.py

function isLevelBox(box) {
  if (box.type !== undefined && box.type !== 'box') return false;
  for (const key of ['pitch_deg', 'roll_deg', 'yaw_deg']) {
    if (box[key] !== undefined && (typeof box[key] !== 'number' || !Number.isFinite(box[key]) || Math.abs(box[key]) > EPS)) {
      return false;
    }
  }
  return box.axis === undefined && box.rotation === undefined && box.quaternion === undefined &&
    box.matrix === undefined && box.transform === undefined;
}

function sweptOnBox(a, b, box) {
  if (!isLevelBox(box)) return false;
  const d = sub(b, a), length = len(d);
  const normal = [d[1] / length, -d[0] / length];
  const corners = [a, b].flatMap(p => [
    p, [p[0] + normal[0] * FINISH_LINE_SUPPORT_M, p[1] + normal[1] * FINISH_LINE_SUPPORT_M],
  ]);
  return corners.every(p => [0, 1].every(k =>
    Math.abs(p[k] - box.centre[k]) <= box.size[k] / 2 + EPS));
}

function supportsFinishLine(a, b, floor) {
  return Math.abs(floor.centre[2] + floor.size[2] / 2) <= EPS && sweptOnBox(a, b, floor);
}

function supportsElevatedFinishLine(a, b, segPoints, geometry) {
  if (segPoints.length === 0) return false;
  const zs = segPoints.map(q => q?.[2]);
  if (zs.some(z => typeof z !== 'number' || !Number.isFinite(z) || z < -EPS)) return false;
  if (Math.max(...zs) - Math.min(...zs) > SURFACE_TOL_M) return false;
  return geometry.some(g =>
    g.role === 'step' &&
    g.size[2] > 0 &&
    Math.abs(g.centre[2] - g.size[2] / 2) <= EPS &&
    zs.every(z => Math.abs(g.centre[2] + g.size[2] / 2 - z) <= SURFACE_TOL_M) &&
    sweptOnBox(a, b, g));
}

// Call after world-boundaries.schema.json validation. endpoints names the endpoint segments
// (entrance and exit, or every traversal's from and finish); each needs its own floor-edge.
// Returns [{rule, subject}].
export function boundaryErrors(world, endpoints) {
  const vertices = world.boundaries.vertices.map(xy), n = vertices.length;
  const names = world.boundaries.edges.map(e => e.name);
  if (names.length !== n) return [{ rule: 'edge-count', subject: 'edges' }];
  if (new Set(names).size !== n) return [{ rule: 'duplicate-name', subject: 'edges' }];
  if (vertices.some((v, i) => len(sub(vertices[(i + 1) % n], v)) <= EPS)) return [{ rule: 'zero-length-edge', subject: 'vertices' }];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if ((j - i) % n === 1 || (j - i) % n === n - 1) continue;
      const a = vertices[i], b = vertices[(i + 1) % n], c = vertices[j], d = vertices[(j + 1) % n];
      if (legsCross(a, b, c, d) || Math.min(nearestOnLeg(a, c, d)[0], nearestOnLeg(c, a, b)[0]) <= EPS) {
        return [{ rule: 'self-intersecting', subject: names[i] + '/' + names[j] }];
      }
    }
  }
  let area = 0;
  for (let i = 0; i < n; i++) area += vertices[i][0] * vertices[(i + 1) % n][1] - vertices[(i + 1) % n][0] * vertices[i][1];
  if (area <= EPS) return [{ rule: 'not-counterclockwise', subject: 'vertices' }];
  const errors = [], tol = world.tolerances.distance_m;
  const walls = world.geometry.filter(g => g.role === 'wall'), floors = world.geometry.filter(g => g.role === 'floor');
  const places = Object.fromEntries(world.places.map(p => [p.name, p]));
  const floorEdges = new Set();
  const finishes = new Set(Array.isArray(world.traversals) ? world.traversals.map(t => t.finish) : ['exit']);
  for (const edge of boundaryEdges(world)) {
    if (edge.kind === 'wall') {
      if (!wallCovers(edge.start, edge.end, walls, tol)) errors.push({ rule: 'wall-edge-off-wall', subject: edge.name });
      continue;
    }
    floorEdges.add(edge.name);
    const finish = edge.kind === 'finish-line';
    const segment = places[edge.name];
    if (finish) {
      if (world.specification?.world_contract_revision !== '0.6.0') errors.push({ rule: 'finish-line-revision', subject: edge.name });
      if (!finishes.has(edge.name)) errors.push({ rule: 'finish-line-not-finish', subject: edge.name });
      const segPoints = segment?.type === 'segment' && Array.isArray(segment.points)
        ? (segment.reference !== undefined ? [...segment.points, segment.reference] : segment.points)
        : null;
      const elevated = segPoints !== null && segPoints.some(q =>
        typeof q?.[2] !== 'number' || !Number.isFinite(q[2]) || Math.abs(q[2]) > EPS);
      if (!floors.some(f => supportsFinishLine(edge.start, edge.end, f)) ||
          (elevated && !supportsElevatedFinishLine(edge.start, edge.end, segPoints, world.geometry))) {
        errors.push({ rule: 'finish-line-unsupported', subject: edge.name });
      }
    } else if (!floors.some(f => onOneSide(edge.start, edge.end, f, tol))) {
      errors.push({ rule: 'floor-edge-off-floor', subject: edge.name });
    }
    if (segment?.type === 'segment') {
      const order = (p, q) => p[0] - q[0] || p[1] - q[1];
      const ends = segment.points.map(xy).sort(order), mine = [edge.start, edge.end].sort(order);
      if (ends.some((p, k) => len(sub(p, mine[k])) > tol)) errors.push({ rule: finish ? 'finish-line-off-segment' : 'floor-edge-off-segment', subject: edge.name });
    }
  }
  for (const name of [...new Set(endpoints)].sort()) {
    if (!floorEdges.has(name)) errors.push({ rule: 'missing-endpoint-edge', subject: name });
  }
  for (const p of world.places) {
    if (p.type === 'pose' && !insideBoundary(world, p.position)) errors.push({ rule: 'spawn-outside', subject: p.name });
    if (p.type === 'polyline' && !p.points.every(q => insideBoundary(world, q) || onPolygon(q, vertices))) {
      errors.push({ rule: 'route-outside', subject: p.name });
    }
  }
  return errors;
}
