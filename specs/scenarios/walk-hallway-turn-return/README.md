<!-- SPDX-License-Identifier: Apache-2.0 -->
# Walk the straight hallway, turn around, and return, scenario 0.2.0

Copyright 2026 Living Proof Labs contributors. [Apache-2.0](../../../LICENSE).

The robot walks down the straight open hallway world `hallway-open` 0.9.0 from
`spawn-entrance` to the far-end `turn-region`, rotates approximately 180 degrees
inside `turn-region` within the 1.50 m clear width, and walks forward in its
body frame back to `return-region`, all in one continuous execution with no
teleport, reset, or stitched separate runs.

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
| As a robot maker, I want to verify that my robot can walk down a narrow hallway, turn around inside its clear width, and walk forward back to the start without hitting walls or falling. | `A robot walks out, turns around, and returns forward` |
| As a verifier, I want ordered phase completion, turnaround rotation, and forward body-relative return derived from continuous recorded pose and orientation rather than an adapter's claimed phase. | `The verifier assesses each trial with the round-trip evaluators` |
| As a reviewer, I want skipping outbound travel, turning at the start, returning backward, premature completion, and missing orientation to produce distinct, honest outcomes. | Negative scenarios in [walk-hallway-turn-return.feature](walk-hallway-turn-return.feature) |

## World reuse and scenario-defined regions

This scenario runs in `hallway-open` content version 0.9.0 from
[livingproof-worlds v2.7.0](https://github.com/Living-Proof-Labs/livingproof-worlds/releases/tag/v2.7.0)
([release commit](https://github.com/Living-Proof-Labs/livingproof-worlds/commit/a47cb7eaee53f25f5de7f97d0eb03ae4e65a2b1e)).
No world files are added or edited.

| Place or region | Source | World coordinates (m) | Role |
| --- | --- | --- | --- |
| `spawn-entrance` | `hallway-open` 0.9.0 | `[-2.5, 0.0, 0.0]`, yaw `0°` | Nominal start pose facing `+x` |
| `passage-centreline` | `hallway-open` 0.9.0 | `[[-3.0, 0.0, 0.0], [3.0, 0.0, 0.0]]` | Reference polyline for `route_length` and `lateral_limit` |
| `turn-region` | scenario data | `x ∈ [1.5, 3.0]`, `y ∈ [-0.75, 0.75]` | Far-end 1.50 m × 1.50 m region where outbound arrives and the turnaround completes |
| `return-region` | scenario data | `x ∈ [-3.0, -1.5]`, `y ∈ [-0.75, 0.75]` | Start-end 1.50 m × 1.50 m region where the forward return completes |

`places.exit` is intentionally omitted. In `livingproof-verifier`'s boundary
plan (`plan_boundary(..., exit=None)`), both end boundaries (`entrance` `floor-edge` at
`x = -3.0` and `exit` `finish-line` at `x = +3.0`, on floor extending to `x = +4.0`) end
the execution as `left-world` instead of prematurely ending the round trip as `mission-done`.

## Phases and evidence rules

Every phase is inferred from the recorded continuous trace (`time_s`,
`base_pose.position`, `base_pose.quaternion` in `[w, x, y, z]` order, and
`contacts`), never from an adapter-reported phase label:

1. **`outbound` (`reach-region`):** Starts at `spawn-entrance` and ends at the
   first sample whose floor projection `(x, y)` lies inside `turn-region`
   (boundaries included).
2. **`turnaround` (`turn-in-region`):** Starting at the `outbound` entry sample,
   tracks continuous unwrapped yaw across visits inside `turn-region` (using
   the heading at entry into the region as the baseline) until the robot
   completes a total net yaw change within `180° ± turn_tolerance_deg` (either
   direction), stays within `±turn_tolerance_deg` of `180°` (facing `-x`), and
   does not accumulate extra full spins (`total_abs_yaw_path <= 180° +
   turn_tolerance_deg`, where small settle overshoots inside tolerance are
   allowed while `+360°` then `-180°` spins are rejected). Rotating at the start
   before entering `turn-region` does not satisfy this phase. Brief re-entry
   into `turn-region` continues tracking relative to the first entry heading
   rather than resetting the baseline.
3. **`return` (`return-to-region`):** Starting at the `turnaround` completion
   sample (or, when no `turn-in-region` phase precedes it, when leaving the
   previous reached region), advances until the first sample whose floor
   projection `(x, y)` lies inside `return-region` (boundaries included). Using
   an anchor point initialized at the start of the leg, each time the horizontal
   displacement `(dx, dy)` from the anchor reaches at least `movement_deadband`,
   it projects `(dx, dy)` onto the normalized midpoint mean of the floor-plane
   body `+x` axis (`R · [1, 0, 0]`) at the anchor and current sample, adds that
   projection to `net_forward`, adds `hypot(dx, dy)` to `total_path`, and
   advances the anchor. This preserves slow steady walking at high sample rates
   such as 50 Hz while suppressing sub-5 mm jitter. Net body-forward displacement
   divided by total horizontal path length must be at least
   `min_forward_fraction`. Returning backward without turning, turning sideways,
   or mixing large backward segments fails this check.

Non-monotonic timestamps or discontinuous jumps (position jump above `0.5 m`
with implied speed above `4.0 m/s`, or single-step yaw jump above `120°`)
indicate invalid evidence rather than a valid round trip. Missing or malformed
`base_pose.quaternion` values yield `INCONCLUSIVE`, never a robot `FAIL`.

## Evaluators

| Evaluator | Measure | FAIL when | Threshold source |
| --- | --- | --- | --- |
| `round-trip-completed` | `phase-sequence-time` | absent or later than `time_limit` | Acceptance (`54 s`) |
| `outbound-reached-turn-region` | `phase-entered` (`outbound`) | absent | Scenario region `turn-region` |
| `turnaround-completed` | `phase-turn` (`turnaround`) | turn not completed inside `turn-region` | `turn_tolerance_deg` (`30°`) |
| `return-forward-travel` | `phase-motion-mode` (`return`) | net body-forward fraction below threshold | `min_forward_fraction` (`0.8`) |
| `round-trip-route-limit` | `max-distance-from-route` | greater than `lateral_limit` | World clear width and robot profile `width` |
| `round-trip-wall-contact` | `wall-contacts` | the list is not empty | Real-geometry contact against walls |
| `round-trip-fall` | `min-base-height` | less than `fall_height` | Configuration profile `locomotion.fall_base_height` |

## Acceptance

| Parameter | Value | Source |
| --- | --- | --- |
| `command_speed` | 0.5 m/s | Reference speed for `time_limit`; no command is sent to the robot |
| `time_limit` | `4 × route_length ÷ command_speed + 10 s` | `54 s` for `route_length` `5.5 m` |
| `turn_tolerance_deg` | `30°` | Acceptance (`180° ± 30°` delta and `180° ± 30°` heading) |
| `min_forward_fraction` | `0.8` | Acceptance (minimum net forward / horizontal path ratio) |
| `movement_deadband` | `0.005 m` | Acceptance (anchor-based deadband ignoring sub-5 mm jitter while preserving slow steady walking) |
| `wall_clearance` | 0.05 m humanoid, 0.10 m quadruped | Robot class |
| `lateral_limit` | `clear_width ÷ 2 − robot_width ÷ 2` | World and robot profile |
| `fall_height` | `locomotion.fall_base_height` | Selected configuration profile |
| Start | exact nominal pose at `spawn-entrance` | No offset |

Preconditions, checked before any trial and giving `UNSUPPORTED` when unmet:
`fits_width`, `configuration_offered`, `scenario_supported` (the robot
manifest's `scenarios` list names `walk-hallway-turn-return`), and
`simulator_declared`.

## How the robot is driven

This scenario omits `command`: the runner sends no velocity or steering command
from the scenario. The robot adapter drives the robot its own way (for example
waypoint navigation or steering commands). Only the observed outcome is graded.

## Reuse by sibling scenarios

The `livingproof-scenario-parameters/0.2` format and phase model are generic so
follow-up scenarios can reuse them without simulator changes:

- Backward straight return: `reach-region` followed by `return-to-region` with
  `motion_mode: "backward"`.
- Corner turnaround and return: `hallway-corner` 0.3.0 with scenario-defined
  `turn-region` and `return-region`, checking `corner` traversal on both legs.
- Corner backward return: same corner world with `motion_mode: "backward"`.

## Status

Catalog conformance tests cover schema validation, region containment inside
`hallway-open` 0.9.0, reference validation, and JS/Python parameter parity.
Evaluator implementation lives in `livingproof-evaluator-scenario`. Robot
adapters do not yet declare `walk-hallway-turn-return` support, and no robot
`PASS` is claimed. Real simulated runs across Unitree G1, Unitree Go1, and
Booster T1 (including honest `FAIL` results when Run Integrity passes) will be
tracked in `release-qualification`.
