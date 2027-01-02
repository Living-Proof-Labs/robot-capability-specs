<!-- SPDX-License-Identifier: Apache-2.0 -->
# Pass through a shipboard watertight doorway, scenario 0.2.0

Copyright 2026 Living Proof Labs contributors. [Apache-2.0](../../../LICENSE).

Real-world situation: a shipboard watertight doorway: 0.80 m clear jambs combined with the 0.30 m coaming across the opening, which a person steps through and over in one passage. The robot starts at `spawn-entrance` of the
straight hallway world `hallway-open` 0.15.0 and walks to the `exit`, dealing with this one
feature on the way. Each scenario in this set focuses on a single doorway or threshold
feature, so results form a capability curve rather than an obstacle course.

The world is `hallway-open` content version 0.15.0 in format `livingproof-world/0.4`
(world contract 0.6.0) from [livingproof-worlds v2.7.0](https://github.com/Living-Proof-Labs/livingproof-worlds/releases/tag/v2.7.0)
([release commit](https://github.com/Living-Proof-Labs/livingproof-worlds/commit/a47cb7eaee53f25f5de7f97d0eb03ae4e65a2b1e); [world-source.json](world-source.json)). Its bytes are pinned as
the catalog fixture `test/fixtures/worlds/hallway-open-0.15.0.world.json`. Acceptance is machine-readable in
[parameters.json](parameters.json), using `livingproof-scenario-parameters/0.1` extended
with the terrain checks `threshold-crossing` and `hazard-contacts`. Formats are defined in
[robot and configuration profiles](../../robots/README.md); terms in the
[glossary](../../../docs/glossary.md).

## World

| Feature | Geometry | Size and position |
| --- | --- | --- |
| Hallway | `floor`, `wall-left`, `wall-right` | As `hallway-open` 0.9.0: 6.00 m trial region (floor extends 1.00 m beyond `exit` as a `finish-line`), 1.50 m clear width, 2.50 m walls |
| Doorway jambs | `jamb-left`, `jamb-right` (role `obstacle`) | Each 0.15 m thick along `x` (`x ∈ [-0.075, 0.075]`), 0.35 m deep from the side wall, 2.49 m tall; clear gap 0.80 m (`y ∈ [-0.40, 0.40]`) |
| Coaming | `coaming` (role `coaming`) | 0.30 m tall × 0.10 m thick along `x` (`x ∈ [-0.05, 0.05]`), 0.80 m across `y`, standing on the floor |

The jambs use role `obstacle` because `livingproof-worlds` 2.3.0 requires the route to
keep `clear_width ÷ 2` from every `wall`, and an `obstacle` top must be below
`wall_height`. They are 2.49 m tall, so no robot can step onto or over them. Contacts
with them are graded by `doorway-jamb-contact` (`hazard-contacts`, target `obstacle`).

`spawn-centre` of `hallway-open` 0.9.0 is omitted because it lies where the feature stands.
Named places `entrance`, `exit`, `passage`, `passage-centreline`, `spawn-entrance` and
`spawn-exit`, and the trial boundaries, are unchanged from 0.9.0.

## Evaluators

| Evaluator | Measure | FAIL when | Threshold source |
| --- | --- | --- | --- |
| `hallway-exit-reached` | `exit-crossing-time` | absent or later than `time_limit` | Acceptance (`49 s`) |
| `sill-crossed` | `threshold-crossing` (target `coaming`, direction `+x`) | absent: the base never passes beyond the far face | World geometry |
| `sill-contact` | `hazard-contacts` (target `coaming`) | the list is not empty | Real-geometry contact |
| `doorway-jamb-contact` | `hazard-contacts` (target `obstacle`) | the list is not empty | Real-geometry contact |
| `hallway-lateral-limit` | `max-distance-from-route` | greater than `lateral_limit` | World clear width and robot profile `width` |
| `hallway-wall-contact` | `wall-contacts` | the list is not empty | Real-geometry contact against walls |
| `hallway-fall` | `min-base-height` | less than `fall_height` | Configuration profile `locomotion.fall_base_height` |

Missing or unreadable pose or contact evidence makes a terrain check `INCONCLUSIVE`
(`not checked`), never `PASS`.

## Acceptance

| Parameter | Value | Source |
| --- | --- | --- |
| `command_speed` | 0.5 m/s | Reference speed for `time_limit`; no command is sent to the robot |
| `time_limit` | `4 × route_length ÷ command_speed + 5 s` | `49 s` for `route_length` `5.5 m` |
| `doorway_clear_width` | 0.80 m | Clear gap between the jambs, used by `fits_width` |
| `wall_clearance` | 0.05 m humanoid, 0.10 m quadruped | Robot class |
| `lateral_limit` | `clear_width ÷ 2 − robot_width ÷ 2` | World and robot profile |
| `fall_height` | `locomotion.fall_base_height` | Selected configuration profile |
| Start | exact nominal pose at `spawn-entrance` | No offset |

Preconditions, checked before any trial and giving `UNSUPPORTED` when unmet:
`fits_width` (robot width + 2 × `wall_clearance` ≤ `doorway_clear_width` 0.80 m), `configuration_offered`, `scenario_supported` (the robot
manifest's `scenarios` list names `walk-hallway-watertight-doorway`), and `simulator_declared`.

## How the robot is driven

This scenario omits `command`: the runner sends no velocity or steering command from the
scenario. The robot adapter drives the robot its own way. Only the observed outcome is graded.

## Status

Catalog conformance tests cover schema validation, world fixture digests, reference
validation, and JavaScript and Python parameter parity. The terrain checks are implemented
in `livingproof-evaluator-scenario` 2.7.0. Robot adapters do not yet declare
`walk-hallway-watertight-doorway` support, and no robot `PASS` is claimed. Qualification across Unitree G1,
Unitree Go1 and Booster T1 in MuJoCo and Gazebo is tracked in `release-qualification`.
