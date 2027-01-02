<!-- SPDX-License-Identifier: Apache-2.0 -->
# World contract, revision 0.6.0

Copyright 2026 Living Proof Labs contributors. [Apache-2.0](../../LICENSE).

This document defines the contract between versioned world content, a consumer,
and conformance evidence. It does not prescribe a robot, controller, transport,
simulator, world geometry, or runtime implementation.

## Versioned world selection

A world is selected by its immutable identifier and content version. Its
definition declares the coordinate frame, geometry and surfaces, placement or
probe regions, reset state, and conformance expectations needed by consumers.
Consumers resolve that declaration through their world-content interface; the
same world declaration can be consumed by different implementations.

All declared distances use metres. Each world declares a right-handed frame,
origin, axes, pose representation, and any permitted placement region. A consumer
must preserve those declarations or report a clear unsupported or invalid-evidence
result. It must not silently substitute a different world or placement.

## User stories and BDD traceability

| Story | Expected outcome | BDD scenario |
| --- | --- | --- |
| As an integrator, I want to select a versioned world without changing consumer-specific world content, so that one declared world can be used by more than one consumer. | The consumer resolves the selected identifier and version through its declared world-content interface. | `A consumer selects a versioned world` |
| As a scenario author, I want declared coordinate and placement conventions, so that a scenario has an unambiguous frame and pose. | The scenario uses the selected world's declared frame and permitted placement region. | `A scenario author uses selected-fixture conventions` |
| As a verifier, I want measurable world expectations, so that I can assess world conformance separately from system behavior. | The verifier checks the selected world's declared geometry, surfaces, reset, and collision expectations. | `A verifier evaluates selected-fixture evidence` |
| As a reviewer, I want retained results with provenance, so that I can inspect what was evaluated. | The result identifies the selected world, contract, consumer, and retained evidence. | `A reviewer inspects retained conformance results` |
| As a verifier, I want an unsupported world feature to fail clearly, so that no consumer silently ignores part of a world. | The consumer reports the unsupported feature by name and the record is not a pass. | `A consumer meets an unsupported world feature` |

The [open hallway world](hallways.md) and [hallway examples](hallways.feature)
are one selected world and consumer matrix; they do not constrain other worlds.

## Named places

A world may declare named places in its own frame: points, line segments,
regions, polylines, and poses. Consumers and scenarios refer to a place by name
and world version, never by re-deriving its coordinates in consumer code.

## Any layout

Revision 0.3.0 adds a layout contract for scenarios that need more than a
straight hallway. A world conforms to it when it meets
[world-layout.schema.json](world-layout.schema.json) (`livingproof-world-layout/0.1`)
and these rules, which a schema cannot express:

- Every floor and wall is an axis-aligned box: a centre and a size, with no
  rotation. Walls may form any layout, such as two hallways meeting at a corner.
  No two boxes overlap, though they may touch.
- Each floor's top surface is at `z = 0` and it is `floor_thickness` thick.
  Each wall rises from `z = 0` to `wall_height` and is `wall_thickness` thick
  across its thin side.
- `entrance` and `exit` are segments on the floor that span `clear_width`, with
  their reference point at the midpoint.
- The route is a polyline on the floor with at least 2 points and no repeated
  point. It starts at the `entrance` reference point, ends at the `exit`
  reference point, and stays at least `clear_width ÷ 2` from every wall, so it
  runs down the middle of each hallway.
- `spawn-entrance` is a pose on the route, facing along the route leg it lies on.
- Every pose place is at least 0.25 m from every wall in the floor plane, so a
  robot is never placed against a wall.
- The frame is right-handed with `+z` up and the floor top surface at `z = 0`.
  A pose's yaw is in degrees, counterclockwise about `+z` from `+x`.

Distances are compared within the world's `tolerances.distance_m` and angles
within `tolerances.angle_deg`.

A scenario names its route polyline in its
[parameter file](../scenarios/walk-hallway/parameters.json) and measures
`route_length` along it, from the point nearest the start pose to the exit.
Worlds written for this layout revision name the route `route-centreline`.
`hallway-open` 0.1.0 predates that name. Its route is `passage-centreline`, and
it conforms unchanged: its released bytes are tested against this contract,
with a route length of 5.5 m.

## Neutral endpoint traversals (revision 0.4.0)

One physical fixture can serve opposite traversal scenarios without mirrored or
copied geometry. This revision adds
[world-traversals.schema.json](world-traversals.schema.json)
(`livingproof-world-layout/0.2`). The earlier schema and directional rules above
remain available for historical worlds. Consumers explicitly choose the layout
schema; they must not infer it from place names.

A neutral layout declares a nonempty `traversals` array. Each entry has a unique
`name` and four place references: `from` and `finish` name distinct `segment`
places, `start` names a `pose`, and `route` names a `polyline`. Unknown traversal
fields, missing references and wrong place types are invalid. Geometry and place
names remain unique. Validate every declared traversal.

Apply the box, floor, wall, clearance, coordinate and tolerance rules in Any
layout to each traversal, substituting its references for the historical roles.
Each endpoint spans the clear width, has its reference at the midpoint, and is
perpendicular to its adjacent route leg within the angular tolerance. The ordered
route starts at `from` and ends at `finish`, on the floor. The start pose is on
the floor and strictly inside the first route leg, not at either vertex, facing
along that leg into the fixture. It remains at least 0.25 m from every wall.
Travel distance is the route arc length remaining from the start pose, not the
straight distance between endpoints. Call `traversalErrors` in
`tooling/world-layout.mjs` after schema validation for reference checks.

For the corner, `forward` binds `end-west`, `spawn-west`, `route-forward`, and
`end-north`; `reverse` binds `end-north`, `spawn-north`, `route-reverse`, and
`end-west`. Routes contain explicitly ordered points. Do not infer reversal or
mirror geometry. A scenario selects matching start, route and finish references
as one consistent tuple. This change does not alter scenario schemas, names,
run manifests or verifier selection.

### Migration and release order

A consumer of layout 0.1 explicitly adds layout 0.2 support before using neutral
places. Publish this catalog revision first. Then livingproof-worlds pins the
actual released tag and resolved commit and publishes corner content 0.2.0 in
world format `livingproof-world/0.3`. The draft test fixture declares an
`unreleased` dependency: it is test data, not a release pin or runnable
integration. Keep released world directories and historical evidence unchanged.

See the published [reusable simple worlds authoring guidance](https://docs.livingprooflabs.com/collaboration-guidelines/docs/developer-interface.html#reusable-simple-worlds).
This is a reading backlink; pinned repository guidance remains authoritative.

## Trial boundaries (revision 0.5.0)

Every world conforming to this revision declares `boundaries`: the closed region on
the floor that a trial is locked to. It must meet
[world-boundaries.schema.json](world-boundaries.schema.json)
(`livingproof-world-boundaries/0.1`) and these rules, which a schema cannot express.
`boundaryErrors` in `tooling/world-layout.mjs` checks them after schema validation.

- `vertices` are `[x, y]` points on the floor, `z = 0`, in the world frame. Edge `i`
  runs from `vertices[i]` to `vertices[(i + 1) % n]`, counterclockwise seen from `+z`,
  so the region is on the left of every edge. There is one edge per vertex. The polygon
  is simple: no zero-length edge, and no two edges cross or touch except neighbours.
- Each edge has a unique `name` and a `kind`. A `wall` edge lies on the footprint of the
  world's wall boxes along its whole length, end to end: the wall boxes, each within the
  distance tolerance of the edge, together cover it, so an opening wider than twice that
  tolerance anywhere along it is refused. A `floor-edge` is an open edge of the floor
  and lies along one side of one floor box: both its ends are within the tolerance of
  that same side, so an edge that cuts across a corner of the box is refused. Walls and floor edges both bound the trial.
- Each endpoint segment has an open edge of the same name that matches its two points:
  `entrance` and `exit` in a layout 0.1 world, and every traversal's `from` and `finish`
  in a layout 0.2 world. It is a `floor-edge`, or, from revision 0.6.0, a `finish-line` where that revision allows one. The region is still declared explicitly and is never derived
  from segment places.
- Every pose place is strictly inside the region. Every route point is inside it or on
  its boundary.

The trial is locked to the region. A runner ends the trial once the robot's base
position, projected on the floor, is no longer strictly inside it. Reaching an edge
counts. The edge crossed is the first one the base step meets, and `boundaryCrossing`
gives it. When the step meets two edges at once, at the vertex they share, the
exit edge wins: a step that ends on or passes through the vertex shared by the exit and a
wall is `mission-done`. Otherwise the edge listed first wins. The end word names the edge class only: the scenario's exit edge (its
`places.exit`, a traversal's `finish`) ends the trial as `mission-done`, and any other
edge, the entrance included, ends it as `left-world`. The edge name is not recorded
anywhere else. The observations and video up to the crossing are kept. A world that
declares no boundaries is untrusted, so its trial is INCONCLUSIVE. That includes every
world released before revision 0.5.0: a trial in a pre-0.5.0 world without boundaries is
INCONCLUSIVE, so its scenarios move to a bounded content version. The scenario's own
time limit stays as the backstop.

Worlds released before this revision keep their bytes and their earlier contract
revision. A world adopts revision 0.5.0 in a new content version. Publish this catalog
revision first. Then livingproof-worlds pins it and publishes the bounded content
versions, and the scenarios move to them.

## Supported finish lines (revision 0.6.0)

Revision 0.6.0 keeps every rule of revision 0.5.0 and adds one boundary edge kind,
`finish-line`: an open trial boundary that lies on supported floor.
A `floor-edge` remains a real physical drop-off. A traversal's `finish` in layout 0.2,
and the `exit` in layout 0.1, may be either `floor-edge` or `finish-line`. Any other
edge declared as `finish-line` is refused.

For an edge from `a` to `b`, the outward normal is the unit vector to the right of
`b - a`, because the trial region is counterclockwise. Sweeping every point of the
segment 1.0 m along that outward normal stays within the same floor box, whose top is
at `z = 0`. Separate adjoining boxes do not combine to provide this support.
`boundaryErrors` refuses a `finish-line` when this support is missing, including a
drop-off less than 1.0 m beyond any part of it. The 1.0 m minimum allows only
floating-point rounding; a drop-off exactly 1.0 m beyond the line is allowed. The trial
region itself does not extend with the floor.

When a `finish-line` matches an elevated segment place (any segment point or
its reference has `|z|` above floating-point rounding), all segment endpoints
and its reference must lie at a single non-negative elevation within `0.001` m
(1 mm, matching ramp-height rounding), and sweeping every point of the edge
1.0 m along that outward normal must also stay within one level, unrotated
axis-aligned `step` box resting on the floor (`z = 0`) with positive thickness
whose top surface is within `0.001` m of every segment point and its reference.
The base `floor` box support check still applies, separate adjoining `step`
boxes do not combine, and a short, narrow, lowered, raised, floating, tilted,
non-box, or surface with another role (such as `ramp` or `obstacle`) is refused
with `finish-line-unsupported`.

A world uses `finish-line` only when its `specification.world_contract_revision` is
`0.6.0`. Revision 0.6.0 also allows endpoints to remain `floor-edge`. Worlds released
under earlier revisions keep their bytes and contract revisions; bounded revision 0.5.0
worlds remain valid. Adopt revision 0.6.0 in a new content version after publishing this
catalog revision.

Termination and grading are unchanged: the trial ends as `mission-done` at the moment
the robot's base reaches or crosses the finish, and leaving through any other edge is
`left-world`. Falls, contacts and wrong exits are graded as before.

## Unsupported features

When a consumer cannot represent a declared feature (for example a geometric
primitive, surface property, or named-place type its engine cannot load), it
must stop with an `UNSUPPORTED` result naming the world, version, and feature.
It must not drop, approximate, or substitute the feature and then report a pass.

## Conformance evidence

A conformance record identifies the catalog version and commit, world contract
revision, world identifier and content version, consumer version and commit,
execution environment, and evidence paths with digests. It retains the selected
world's declared geometry/frame measurements, reset result, collision result,
and required rendered or machine-readable outputs.

World-specific collision expectations declare the target surfaces, probe shape,
initial pose, gravity/contact settings where applicable, permitted drive method,
sampling, measurement method, and tolerance. A consumer returns an unsupported
or invalid-evidence result when it cannot meet a declared expectation. Results
from distinct consumers need not have identical physics trajectories, contact
forces, timestamps, or rendered pixels. Equivalent geometry does not imply
identical physics.

## Status

This contract and its Gherkin examples are authored and parser-validated in this
catalog. World assets, consumer adapters, engine execution, and measured
conformance records are not implemented here. World data will live in a separate
[Living-Proof-Labs/livingproof-worlds](https://github.com/Living-Proof-Labs/livingproof-worlds) repository; simulator adapters live in their own consumers.
