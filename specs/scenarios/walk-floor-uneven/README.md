<!-- SPDX-License-Identifier: Apache-2.0 -->
# Walk across an uneven floor with scattered debris, scenario 0.2.0

Copyright 2026 Living Proof Labs contributors. [Apache-2.0](../../../LICENSE).

Real-world situation: walking through a factory, warehouse, or construction aisle with low uneven floor bumps/plates (0.02–0.03 m tall) and scattered low floor debris (0.06–0.08 m tall blocks) without kicking the debris, touching the walls, straying past the route limit, or falling. The robot starts at `spawn-entrance` of the
world `floor-uneven` 0.2.0 and traverses to `exit` along `passage-centreline`, focusing on
this single task rather than a multi-challenge obstacle course.

The world is `floor-uneven` content version 0.2.0 in format `livingproof-world/0.4`
(world contract 0.6.0) from [livingproof-worlds v2.7.0](https://github.com/Living-Proof-Labs/livingproof-worlds/releases/tag/v2.7.0)
([release commit](https://github.com/Living-Proof-Labs/livingproof-worlds/commit/a47cb7eaee53f25f5de7f97d0eb03ae4e65a2b1e); [world-source.json](world-source.json)). Its bytes are pinned as
the catalog fixture `test/fixtures/worlds/floor-uneven-0.2.0.world.json`. Acceptance is machine-readable in
[parameters.json](parameters.json), using `livingproof-scenario-parameters/0.1`. Formats are
defined in [robot and configuration profiles](../../robots/README.md); terms in the
[glossary](../../../docs/glossary.md).

## World

| Feature | Geometry | Size and position |
| --- | --- | --- |
| Corridor | `floor`, `wall-left`, `wall-right` | 6.00 m trial region (floor 7.00 m long, extending 1.00 m beyond the `exit` `finish-line`), 1.50 m clear width, 2.50 m walls |
| Floor bumps | `bump-1`, `bump-2` (role `step`) | Walkable floor plates: 0.60 m × 1.50 m × 0.02 m at `x = -0.90 m`, and 0.60 m × 1.50 m × 0.03 m at `x = +0.60 m` |
| Floor debris | `debris-1`, `debris-2`, `debris-3` (role `obstacle`) | Staggered low blocks (0.06–0.08 m tall) at `(-1.65, -0.48)`, `(-0.15, +0.45)`, and `(+1.35, -0.45)` |

## Evaluators

| Evaluator | Measure | FAIL when | Threshold source |
| --- | --- | --- | --- |
| `hallway-exit-reached` | `exit-crossing-time` | absent or later than `time_limit` | Acceptance (`49 s`) |
| `debris-contact` | `hazard-contacts` (target `obstacle`) | the list is not empty | Real-geometry contact against debris |
| `hallway-lateral-limit` | `max-distance-from-route` | greater than `lateral_limit` | World clear width and robot profile `width` |
| `hallway-wall-contact` | `wall-contacts` | the list is not empty | Real-geometry contact against walls |
| `hallway-fall` | `min-base-height` | less than `fall_height` | Configuration profile `locomotion.fall_base_height` |

Missing or unreadable pose or contact evidence makes a check `INCONCLUSIVE`
(`not checked`), never `PASS`.

## Acceptance

| Parameter | Value | Source |
| --- | --- | --- |
| `command_speed` | 0.5 m/s | Reference speed for `time_limit`; no command is sent to the robot |
| `time_limit` | `4 × route_length ÷ command_speed + 5 s` | `49 s` for `route_length` `5.5 m` |
| `wall_clearance` | 0.05 m humanoid, 0.10 m quadruped | Robot class |
| `lateral_limit` | `clear_width ÷ 2 − robot_width ÷ 2` | World and robot profile |
| `fall_height` | `locomotion.fall_base_height` | Selected configuration profile |
| Start | exact nominal pose at `spawn-entrance` | No offset |

Preconditions, checked before any trial and giving `UNSUPPORTED` when unmet:
`fits_width` (robot width + 2 × `wall_clearance` ≤ clear width), `configuration_offered`, `scenario_supported` (the robot
manifest's `scenarios` list names `walk-floor-uneven`), and `simulator_declared`.

## How the robot is driven

This scenario omits `command`: the runner sends no velocity or steering command from the
scenario. The robot adapter drives the robot its own way. Only the observed outcome is graded.

## Status

Catalog conformance tests cover schema validation, world fixture digests, reference
validation, and JavaScript and Python parameter parity. The terrain checks are implemented
in `livingproof-evaluator-scenario` 2.7.0. Robot adapters do not yet declare
`walk-floor-uneven` support, and no robot `PASS` is claimed. Qualification across Unitree G1,
Unitree Go1 and Booster T1 in MuJoCo and Gazebo is tracked in `release-qualification`.
