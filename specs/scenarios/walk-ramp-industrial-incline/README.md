<!-- SPDX-License-Identifier: Apache-2.0 -->
# Walk up an industrial 1:8 ramp, scenario 0.2.0

Copyright 2026 Living Proof Labs contributors. [Apache-2.0](../../../LICENSE).

Real-world situation: climbing a steeper industrial 1:8 (7.13 deg, 12.5% grade) loading-dock or plant ramp onto a raised top landing. The robot starts at `spawn-bottom` of the
world `ramp-industrial` 0.2.0 and traverses to `end-top` along `route-up`, focusing on
this single task rather than a multi-challenge obstacle course.

The world is `ramp-industrial` content version 0.2.0 in format `livingproof-world/0.4`
(world contract 0.6.0) from [livingproof-worlds v2.7.0](https://github.com/Living-Proof-Labs/livingproof-worlds/releases/tag/v2.7.0)
([release commit](https://github.com/Living-Proof-Labs/livingproof-worlds/commit/a47cb7eaee53f25f5de7f97d0eb03ae4e65a2b1e); [world-source.json](world-source.json)). Its bytes are pinned as
the catalog fixture `test/fixtures/worlds/ramp-industrial-0.2.0.world.json`. Acceptance is machine-readable in
[parameters.json](parameters.json), using `livingproof-scenario-parameters/0.1`. Formats are
defined in [robot and configuration profiles](../../robots/README.md); terms in the
[glossary](../../../docs/glossary.md).

## World

| Feature | Geometry | Size and position |
| --- | --- | --- |
| Corridor | `floor`, `wall-left`, `wall-right` | 8.00 m trial region (floor 10.00 m long, extending 1.00 m beyond both `finish-line` ends), 1.50 m clear width, 2.50 m walls |
| Industrial ramp | `ramp-industrial` (role `ramp`, type `box`) | 3.20 m long × 1.50 m wide × 0.02 m thick, pitched +7.13 deg (1:8 grade) along `+x` |
| Top landing | `landing-top` (role `step`) | 3.41 m long × 1.50 m wide × 0.4168 m tall (`x ∈ [1.59, 5.00]`, extending 1.00 m beyond `end-top`), region `landing` (`x ∈ [1.8, 3.9], z = 0.4168`) |

## Evaluators

| Evaluator | Measure | FAIL when | Threshold source |
| --- | --- | --- | --- |
| `hallway-exit-reached` | `exit-crossing-time` | absent or later than `time_limit` | Acceptance (`65 s`) |
| `landing-reached` | `raised-landing` (place `landing`) | absent: the base never reaches `landing` upright at the ramp crest | World geometry |
| `hallway-lateral-limit` | `max-distance-from-route` | greater than `lateral_limit` | World clear width and robot profile `width` |
| `hallway-wall-contact` | `wall-contacts` | the list is not empty | Real-geometry contact against walls |
| `hallway-fall` | `min-base-height` | less than `fall_height` | Configuration profile `locomotion.fall_base_height` |

Missing or unreadable pose or contact evidence makes a check `INCONCLUSIVE`
(`not checked`), never `PASS`.

## Acceptance

| Parameter | Value | Source |
| --- | --- | --- |
| `command_speed` | 0.5 m/s | Reference speed for `time_limit`; no command is sent to the robot |
| `time_limit` | `4 × route_length ÷ command_speed + 5 s` | `65 s` for `route_length` `7.5 m` |
| `wall_clearance` | 0.05 m humanoid, 0.10 m quadruped | Robot class |
| `lateral_limit` | `clear_width ÷ 2 − robot_width ÷ 2` | World and robot profile |
| `fall_height` | `locomotion.fall_base_height` | Selected configuration profile |
| Start | exact nominal pose at `spawn-bottom` | No offset |

Preconditions, checked before any trial and giving `UNSUPPORTED` when unmet:
`fits_width` (robot width + 2 × `wall_clearance` ≤ clear width), `configuration_offered`, `scenario_supported` (the robot
manifest's `scenarios` list names `walk-ramp-industrial-incline`), and `simulator_declared`.

## How the robot is driven

This scenario omits `command`: the runner sends no velocity or steering command from the
scenario. The robot adapter drives the robot its own way. Only the observed outcome is graded.

## Status

Catalog conformance tests cover schema validation, world fixture digests, reference
validation, and JavaScript and Python parameter parity. The terrain checks are implemented
in `livingproof-evaluator-scenario` 2.7.0. Robot adapters do not yet declare
`walk-ramp-industrial-incline` support, and no robot `PASS` is claimed. Qualification across Unitree G1,
Unitree Go1 and Booster T1 in MuJoCo and Gazebo is tracked in `release-qualification`.
