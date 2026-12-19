<!-- SPDX-License-Identifier: Apache-2.0 -->
# Walk around the corner hallway, turn around, and return, scenario 0.1.0

Copyright 2026 Living Proof Labs contributors. [Apache-2.0](../../../LICENSE).

The robot walks along the west arm of the corner hallway world `hallway-corner`
0.3.0 from `spawn-west` through `corner` and up the north arm to
`turn-region`, rotates approximately 180 degrees inside `turn-region` within the
1.50 m clear width, and walks forward back through `corner` along the reversed
route to `return-region`, all in one continuous execution with no teleport,
reset, or stitched separate runs.

This scenario reuses the released `hallway-corner` 0.3.0 geometry unchanged
([world-source.json](world-source.json)). Scenario-defined regions live in
[parameters.json](parameters.json), using the
[`livingproof-scenario-parameters/0.2`](../scenario-parameters-v0.2.schema.json)
format so existing `0.1` single-pass scenarios stay unchanged. Formats are
defined in [robot and configuration profiles](../../robots/README.md); terms in
the [glossary](../../../docs/glossary.md).

## Stories

| Story | Scenario |
| --- | --- |
| As a robot maker, I want to verify that my robot can navigate a right-angle hallway, turn around inside the far arm's clear width, and walk forward back around the corner to the start without hitting walls or falling. | `A robot walks around the corner, turns around, and returns forward` |
| As a verifier, I want corner traversal on both legs, ordered phase completion, turnaround rotation, and forward body-relative return derived from continuous recorded pose and orientation rather than an adapter's claimed phase. | `The verifier assesses each trial with the corner round-trip evaluators` |
| As a reviewer, I want skipping outbound travel, skipping the corner on either leg, turning at the start or inside the corner, returning backward, premature completion, and missing orientation to produce distinct, honest outcomes. | Negative scenarios in [walk-corner-turn-return.feature](walk-corner-turn-return.feature) |

## World reuse and scenario-defined regions

This scenario runs in `hallway-corner` content version 0.3.0 from
[livingproof-worlds v2.0.0](https://github.com/Living-Proof-Labs/livingproof-worlds/releases/tag/v2.0.0)
([release commit](https://github.com/Living-Proof-Labs/livingproof-worlds/commit/c8dc39c0855119acb9571772ed76d940c6829729)).
No world files are added or edited.

| Place or region | Source | World coordinates (m) | Role |
| --- | --- | --- | --- |
| `spawn-west` | `hallway-corner` 0.3.0 | `[-2.5, 0.0, 0.0]`, yaw `0°` | Nominal start pose facing `+x` (east) |
| `route-forward` | `hallway-corner` 0.3.0 | `[[-3.0, 0.0, 0.0], [0.0, 0.0, 0.0], [0.0, 3.0, 0.0]]` | Reference polyline for `route_length` and `lateral_limit` across both legs (identical geometry to `route-reverse`) |
| `corner` | scenario data (matches `hallway-corner` 0.3.0 `corner` place) | `x ∈ [-0.75, 0.75]`, `y ∈ [-0.75, 0.75]` | 1.50 m × 1.50 m intersection traversed on both the outbound leg and the return leg |
| `turn-region` | scenario data | `x ∈ [-0.75, 0.75]`, `y ∈ [1.5, 3.0]` | Far-end 1.50 m × 1.50 m region in the north arm where outbound arrives and the turnaround completes |
| `return-region` | scenario data | `x ∈ [-3.0, -1.5]`, `y ∈ [-0.75, 0.75]` | Start-end 1.50 m × 1.50 m region in the west arm where the forward return completes |

`places.exit` is intentionally omitted. In `livingproof-verifier`'s boundary
plan (`plan_boundary(..., exit=None)`), both open floor edges (`end-west` at
`x = -3.0` and `end-north` at `y = 3.0`) end the execution as `left-world`
instead of prematurely ending the round trip as `mission-done`.

`places.through` is intentionally empty because single-pass `passes-through-places`
checks require `places.exit` and only inspect the first visit. Both corner
traversals are enforced strictly in temporal order through `phases`.

## Phases and evidence rules

Every phase is inferred from the recorded continuous trace (`time_s`,
`base_pose.position`, `base_pose.quaternion` in `[w, x, y, z]` order, and
`contacts`), never from an adapter-reported phase label:

1. **`outbound-corner` (`reach-region`):** Starts at `spawn-west` and ends at
   the first sample whose floor projection `(x, y)` lies inside `corner`
   (boundaries included).
2. **`outbound` (`reach-region`):** Starting at `outbound-corner` entry,
   advances until the first sample whose floor projection `(x, y)` lies inside
   `turn-region` (boundaries included). Skipping `corner` on the outbound leg
   even if `corner` is entered later on the return leg fails this phase.
3. **`turnaround` (`turn-in-region`):** Starting at the `outbound` entry
   sample, tracks continuous unwrapped yaw across visits inside `turn-region`
   (bounded before entering `corner` on the return leg, keeping the original
   entry heading as the baseline) until the robot completes a total net yaw
   change within `180° ± turn_tolerance_deg` (either direction), faces within
   `±turn_tolerance_deg` of `-90°` (south back toward `corner`), and does not
   accumulate extra full spins (`total_abs_yaw_path <= 180° +
   turn_tolerance_deg`). Rotating at the start or inside `corner` after leaving
   `turn-region` does not satisfy this phase.
4. **`return-corner` (`return-to-region`):** Starting at the `turnaround`
   completion sample, advances until the first sample whose floor projection
   `(x, y)` lies inside `corner` (boundaries included). Using an anchor point
   initialized at the start of the leg, each horizontal displacement `(dx, dy)`
   reaching at least `movement_deadband` is projected onto the normalized
   midpoint mean of the floor-plane body `+x` axis (`R · [1, 0, 0]`) at the
   anchor and current sample. Net body-forward displacement divided by total
   horizontal path length must be at least `min_forward_fraction`.
5. **`return` (`return-to-region`):** Starting at the `return-corner` entry
   sample (measuring travel through `corner` and along the west arm without
   skipping the corner), advances until the first sample whose floor projection
   `(x, y)` lies inside `return-region` (boundaries included), requiring net
   body-forward displacement divided by total horizontal path length of at least
   `min_forward_fraction`.

Non-monotonic timestamps or discontinuous jumps (position jump above `0.5 m`
with implied speed above `4.0 m/s`, or single-step yaw jump above `120°`)
indicate invalid evidence rather than a valid round trip. Missing or malformed
`base_pose.quaternion` values yield `INCONCLUSIVE`, never a robot `FAIL`.

## Evaluators

| Evaluator | Measure | FAIL when | Threshold source |
| --- | --- | --- | --- |
| `round-trip-completed` | `phase-sequence-time` | absent or later than `time_limit` | Acceptance (`54 s`) |
| `outbound-passed-corner` | `phase-entered` (`outbound-corner`) | absent | Scenario region `corner` |
| `outbound-reached-turn-region` | `phase-entered` (`outbound`) | absent | Scenario region `turn-region` |
| `turnaround-completed` | `phase-turn` (`turnaround`) | turn not completed inside `turn-region` | `turn_tolerance_deg` (`30°`) |
| `return-corner-forward-travel` | `phase-motion-mode` (`return-corner`) | net body-forward fraction below threshold | `min_forward_fraction` (`0.8`) |
| `return-forward-travel` | `phase-motion-mode` (`return`) | net body-forward fraction below threshold | `min_forward_fraction` (`0.8`) |
| `round-trip-route-limit` | `max-distance-from-route` | greater than `lateral_limit` | World clear width and robot profile `width` |
| `round-trip-wall-contact` | `wall-contacts` | the list is not empty | Real-geometry contact against walls |
| `round-trip-fall` | `min-base-height` | less than `fall_height` | Configuration profile `locomotion.fall_base_height` |

## Acceptance

| Parameter | Value | Source |
| --- | --- | --- |
| `command_speed` | 0.5 m/s | Reference speed for `time_limit`; no command is sent to the robot |
| `time_limit` | `4 × route_length ÷ command_speed + 10 s` | `54 s` for `route_length` `5.5 m` |
| `turn_tolerance_deg` | `30°` | Acceptance (`180° ± 30°` delta and `-90° ± 30°` heading) |
| `min_forward_fraction` | `0.8` | Acceptance (minimum net forward / horizontal path ratio on each return phase) |
| `movement_deadband` | `0.005 m` | Acceptance (anchor-based deadband ignoring sub-5 mm jitter while preserving slow steady walking) |
| `wall_clearance` | 0.05 m humanoid, 0.10 m quadruped | Robot class |
| `lateral_limit` | `clear_width ÷ 2 − robot_width ÷ 2` | World and robot profile |
| `fall_height` | `locomotion.fall_base_height` | Selected configuration profile |
| Start | exact nominal pose at `spawn-west` | No offset |

Preconditions, checked before any trial and giving `UNSUPPORTED` when unmet:
`fits_width`, `configuration_offered`, `scenario_supported` (the robot
manifest's `scenarios` list names `walk-corner-turn-return`), and
`simulator_declared`.

## How the robot is driven

This scenario omits `command`: the runner sends no velocity or steering command
from the scenario. The robot adapter drives the robot its own way (for example
waypoint navigation or steering commands). Only the observed outcome is graded.

## Reuse by sibling scenarios

This scenario reuses the same `livingproof-scenario-parameters/0.2` format and
phase model introduced by
[`walk-hallway-turn-return`](../walk-hallway-turn-return/README.md) and
[`walk-hallway-backward-return`](../walk-hallway-backward-return/README.md)
without schema or simulator changes. The corner backward-return follow-up can
reuse the same `hallway-corner` 0.3.0 regions with `motion_mode: "backward"`
and corner steering without a 180-degree far-end turnaround.

## Status

Catalog conformance tests cover schema validation, region containment inside
`hallway-corner` 0.3.0, reference validation, and JavaScript/Python parameter
parity. Evaluator checks live in `livingproof-evaluator-scenario` using the
generic multi-phase engine. Robot adapters do not yet declare
`walk-corner-turn-return` support, and no robot `PASS` is claimed. Real
simulated runs across Unitree G1, Unitree Go1, and Booster T1 (including honest
`FAIL` results when Run Integrity passes) will be tracked in
`release-qualification`.
