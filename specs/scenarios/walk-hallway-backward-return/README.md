<!-- SPDX-License-Identifier: Apache-2.0 -->
# Walk the straight hallway and return backward without turning around, scenario 0.2.0

Copyright 2026 Living Proof Labs contributors. [Apache-2.0](../../../LICENSE).

The robot walks down the straight open hallway world `hallway-open` 0.9.0 from
`spawn-entrance` to the far-end `far-region`, and then returns backward in its
body frame back to `return-region` while retaining its outbound heading without
turning around, all in one continuous execution with no teleport, reset, or
stitched separate runs.

This scenario reuses the released `hallway-open` 0.9.0 geometry unchanged
([world-source.json](world-source.json)). Scenario-defined regions live in
[parameters.json](parameters.json), using the
[`livingproof-scenario-parameters/0.2`](../scenario-parameters-v0.2.schema.json)
format so existing `0.1` single-pass scenarios stay unchanged. Formats are
defined in [robot and configuration profiles](../../robots/README.md); terms in
the [glossary](../../../docs/glossary.md).

## Stories

| Story | Scenario |
| --- | --- |
| As a robot maker, I want to verify that my robot can walk down a narrow hallway and return backward along the same route without turning around, hitting walls, or falling. | `A robot walks out and returns backward without turning around` |
| As a verifier, I want ordered phase completion, backward body-relative return, and outbound heading retention derived from continuous recorded pose and orientation rather than an adapter's claimed phase. | `The verifier assesses each trial with the round-trip evaluators` |
| As a reviewer, I want skipping outbound travel, turning around at the far end, spinning back, drifting sideways, premature completion, and missing orientation to produce distinct, honest outcomes. | Negative scenarios in [walk-hallway-backward-return.feature](walk-hallway-backward-return.feature) |

## World reuse and scenario-defined regions

This scenario runs in `hallway-open` content version 0.9.0 from
[livingproof-worlds v2.7.0](https://github.com/Living-Proof-Labs/livingproof-worlds/releases/tag/v2.7.0)
([release commit](https://github.com/Living-Proof-Labs/livingproof-worlds/commit/a47cb7eaee53f25f5de7f97d0eb03ae4e65a2b1e)).
No world files are added or edited.

| Place or region | Source | World coordinates (m) | Role |
| --- | --- | --- | --- |
| `spawn-entrance` | `hallway-open` 0.9.0 | `[-2.5, 0.0, 0.0]`, yaw `0°` | Nominal start pose facing `+x` |
| `passage-centreline` | `hallway-open` 0.9.0 | `[[-3.0, 0.0, 0.0], [3.0, 0.0, 0.0]]` | Reference polyline for `route_length` and `lateral_limit` |
| `far-region` | scenario data | `x ∈ [1.5, 3.0]`, `y ∈ [-0.75, 0.75]` | Far-end 1.50 m × 1.50 m region where outbound arrives and the robot reverses direction |
| `return-region` | scenario data | `x ∈ [-3.0, -1.5]`, `y ∈ [-0.75, 0.75]` | Start-end 1.50 m × 1.50 m region where the backward return completes |

`places.exit` is intentionally omitted. In `livingproof-verifier`'s boundary
plan (`plan_boundary(..., exit=None)`), both end boundaries (`entrance` `floor-edge` at
`x = -3.0` and `exit` `finish-line` at `x = +3.0`, on floor extending to `x = +4.0`) end
the execution as `left-world` instead of prematurely ending the round trip as `mission-done`.

## Phases and evidence rules

Every phase is inferred from the recorded continuous trace (`time_s`,
`base_pose.position`, `base_pose.quaternion` in `[w, x, y, z]` order, and
`contacts`), never from an adapter-reported phase label:

1. **`outbound` (`reach-region`):** Starts at `spawn-entrance` and ends at the
   first sample whose floor projection `(x, y)` lies inside `far-region`
   (boundaries included).
2. **`return` (`return-to-region` with `motion_mode: "backward"` and `heading_tolerance_limit: "heading_tolerance_deg"`):**
   Advances from the `outbound` entry sample until the first sample whose floor
   projection `(x, y)` lies inside `return-region` (boundaries included).
   - **Backward body-relative travel:** Starting at the first exit from
     `far-region` toward `return-region`, uses an anchor point and projects each
     horizontal displacement `(dx, dy)` of at least `movement_deadband` onto the
     normalized midpoint mean of the floor-plane body `+x` axis
     (`R · [1, 0, 0]`) at the anchor and current sample. Net body-backward
     displacement (`-net_forward`) divided by total horizontal path length must
     be at least `min_backward_fraction`. Returning forward after turning
     around, moving sideways, or mixing large forward segments fails this check.
   - **Heading retention (no turnaround):** Across every sample from entering
     `far-region` through entering `return-region` (including any brief dip out
     of `far-region` and re-entry), the maximum absolute unwrapped yaw deviation
     from the heading at entry into `far-region` must stay at or below
     `heading_tolerance_deg`. Turning around at the far end (even if the robot
     spins back before leaving `far-region`), performing a full spin, or
     drifting past `heading_tolerance_deg` while backing up fails this check.

Non-monotonic timestamps or discontinuous jumps (position jump above `0.5 m`
with implied speed above `4.0 m/s`, or single-step yaw jump above `120°`)
indicate invalid evidence rather than a valid round trip. Missing or malformed
`base_pose.quaternion` values yield `INCONCLUSIVE`, never a robot `FAIL`.

## Evaluators

| Evaluator | Measure | FAIL when | Threshold source |
| --- | --- | --- | --- |
| `round-trip-completed` | `phase-sequence-time` | absent or later than `time_limit` | Acceptance (`54 s`) |
| `outbound-reached-far-region` | `phase-entered` (`outbound`) | absent | Scenario region `far-region` |
| `return-backward-travel` | `phase-motion-mode` (`return`) | net body-backward fraction below threshold or unwrapped yaw deviation exceeds heading tolerance | `min_backward_fraction` (`0.8`) and `heading_tolerance_deg` (`30°`) |
| `round-trip-route-limit` | `max-distance-from-route` | greater than `lateral_limit` | World clear width and robot profile `width` |
| `round-trip-wall-contact` | `wall-contacts` | the list is not empty | Real-geometry contact against walls |
| `round-trip-fall` | `min-base-height` | less than `fall_height` | Configuration profile `locomotion.fall_base_height` |

## Acceptance

| Parameter | Value | Source |
| --- | --- | --- |
| `command_speed` | 0.5 m/s | Reference speed for `time_limit`; no command is sent to the robot |
| `time_limit` | `4 × route_length ÷ command_speed + 10 s` | `54 s` for `route_length` `5.5 m` (allows slower backward locomotion and stop-and-reverse headroom) |
| `heading_tolerance_deg` | `30°` | Acceptance (maximum unwrapped yaw deviation from outbound arrival heading across transition and return) |
| `min_backward_fraction` | `0.8` | Acceptance (minimum net backward / horizontal path ratio) |
| `movement_deadband` | `0.005 m` | Acceptance (anchor-based deadband ignoring sub-5 mm jitter while preserving slow steady walking) |
| `wall_clearance` | 0.05 m humanoid, 0.10 m quadruped | Robot class |
| `lateral_limit` | `clear_width ÷ 2 − robot_width ÷ 2` | World and robot profile |
| `fall_height` | `locomotion.fall_base_height` | Selected configuration profile |
| Start | exact nominal pose at `spawn-entrance` | No offset |

Preconditions, checked before any trial and giving `UNSUPPORTED` when unmet:
`fits_width`, `configuration_offered`, `scenario_supported` (the robot
manifest's `scenarios` list names `walk-hallway-backward-return`), and
`simulator_declared`.

## How the robot is driven

This scenario omits `command`: the runner sends no velocity or steering command
from the scenario. The robot adapter drives the robot its own way (for example
forward then reverse velocity commands). Only the observed outcome is graded.

## Relation to sibling scenarios

This scenario is distinct from
[`walk-hallway-turn-return`](../walk-hallway-turn-return/README.md) (which
requires an approximately 180-degree turnaround and forward return). A passing
one-way run or turnaround-return run does not establish backward-return
capability. Corner variants reuse `hallway-corner` 0.3.0 in separate
specifications.

## Status

Catalog conformance tests cover schema validation, region containment inside
`hallway-open` 0.9.0, reference validation, and JavaScript and Python parameter
parity.
Evaluator implementation lives in `livingproof-evaluator-scenario`. Robot
adapters do not yet declare `walk-hallway-backward-return` support, and no
robot `PASS` is claimed. Real simulated runs across Unitree G1, Unitree Go1,
and Booster T1 (including honest `FAIL` results when Run Integrity passes) will
be tracked in `release-qualification`.
