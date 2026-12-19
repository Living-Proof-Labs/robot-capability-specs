<!-- SPDX-License-Identifier: Apache-2.0 -->
# Walk around the corner hallway and return backward without turning around, scenario 0.1.0

Copyright 2026 Living Proof Labs contributors. [Apache-2.0](../../../LICENSE).

The robot walks along the west arm of the corner hallway world `hallway-corner`
0.3.0 from `spawn-west` through `corner` and up the north arm to `far-region`,
and then returns backward in its body frame down the north arm into `corner`
without turning around at the far end, steers backward around the right-angle
bend through `corner`, and backs along the west arm into `return-region`, all
in one continuous execution with no teleport, reset, or stitched separate runs.

Here, returning without turning around means there is no 180-degree turnaround
at the far end. Backward locomotion may steer through the bend so the robot
backs along both arms rather than keeping a globally frozen yaw that would turn
the west arm into sideways walking.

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
| As a robot maker, I want to verify that my robot can navigate a right-angle hallway and return backward along the reversed route without a far-end turnaround, hitting walls, or falling. | `A robot walks around the corner and returns backward without turning around` |
| As a verifier, I want corner traversal on both legs, ordered phase completion, backward body-relative travel, and bounded steering derived from continuous recorded pose and orientation rather than an adapter's claimed phase. | `The verifier assesses each trial with the corner backward round-trip evaluators` |
| As a reviewer, I want skipping outbound travel, skipping the corner on either leg, turning around at the far end, spinning back, sliding sideways with frozen yaw, spinning inside the corner, premature completion, and missing orientation to produce distinct, honest outcomes. | Negative scenarios in [walk-corner-backward-return.feature](walk-corner-backward-return.feature) |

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
| `far-region` | scenario data | `x ∈ [-0.75, 0.75]`, `y ∈ [1.5, 3.0]` | Far-end 1.50 m × 1.50 m region in the north arm where outbound arrives and the robot reverses direction |
| `return-region` | scenario data | `x ∈ [-3.0, -1.5]`, `y ∈ [-0.75, 0.75]` | Start-end 1.50 m × 1.50 m region in the west arm where the backward return completes |

`places.exit` is intentionally omitted. In `livingproof-verifier`'s boundary
plan (`plan_boundary(..., exit=None)`), both open floor edges (`end-west` at
`x = -3.0` and `end-north` at `y = 3.0`) end the execution as `left-world`
instead of prematurely ending the round trip as `mission-done`.

`places.through` is intentionally empty because single-pass
`passes-through-places` checks require `places.exit` and only inspect the first
visit. Both corner traversals are enforced strictly in temporal order through
`phases`.

## Phases and evidence rules

Every phase is inferred from the recorded continuous trace (`time_s`,
`base_pose.position`, `base_pose.quaternion` in `[w, x, y, z]` order, and
`contacts`), never from an adapter-reported phase label:

1. **`outbound-corner` (`reach-region`):** Starts at `spawn-west` and ends at
   the first sample whose floor projection `(x, y)` lies inside `corner`
   (boundaries included).
2. **`outbound` (`reach-region`):** Starting at `outbound-corner` entry,
   advances until the first sample whose floor projection `(x, y)` lies inside
   `far-region` (boundaries included). Skipping `corner` on the outbound leg
   even if `corner` is entered later on the return leg fails this phase.
3. **`return-corner` (`return-to-region` with `motion_mode: "backward"` and `heading_tolerance_limit: "heading_tolerance_deg"`):**
   Advances from the `outbound` entry sample until the first sample whose floor
   projection `(x, y)` lies inside `corner` (boundaries included).
   - **Backward body-relative travel:** Starting at the final exit from
     `far-region` toward `corner`, uses an anchor point and projects each
     horizontal displacement `(dx, dy)` of at least `movement_deadband` onto the
     normalized midpoint mean of the floor-plane body `+x` axis
     (`R · [1, 0, 0]`) at the anchor and current sample. Net body-backward
     displacement (`-net_forward`) divided by total horizontal path length must
     be at least `min_backward_fraction`.
   - **Far-end heading retention (no turnaround):** Across every sample from
     entering `far-region` through entering `corner` (including any brief dip
     out of `far-region` and re-entry), the maximum absolute unwrapped yaw
     deviation from the heading at entry into `far-region` must stay at or below
     `heading_tolerance_deg` (`30°`). Turning around at the far end (even if the
     robot spins back before leaving `far-region`) or turning sideways fails
     this check.
4. **`return` (`return-to-region` with `motion_mode: "backward"` and `heading_tolerance_limit: "bend_heading_tolerance_deg"`):**
   Starting at the `return-corner` entry sample (measuring travel through
   `corner` and along the west arm without skipping the corner), advances until
   the first sample whose floor projection `(x, y)` lies inside `return-region`
   (boundaries included).
   - **Backward body-relative travel through the bend:** Requires net
     body-backward displacement divided by total horizontal path length of at
     least `min_backward_fraction`, using the midpoint body `+x` projection so
     smooth backward arc steering and in-corner steering both pass while
     keeping yaw globally frozen (sideways along the west arm) or turning to
     walk forward fails.
   - **Bounded bend steering:** Across every sample from entering `corner`
     through entering `return-region`, the maximum absolute unwrapped yaw
     deviation from the heading at entry into `corner` must stay at or below
     `bend_heading_tolerance_deg` (`120°`, allowing the `90°` corner bend plus
     `30°` tolerance). A `180°` turnaround inside `corner` (even if reversed
     back) or a wrong-way `270°` spin fails this check.

Non-monotonic timestamps or discontinuous jumps (position jump above `0.5 m`
with implied speed above `4.0 m/s`, or single-step yaw jump above `120°`)
indicate invalid evidence rather than a valid round trip. Missing or malformed
`base_pose.quaternion` values yield `INCONCLUSIVE`, never a robot `FAIL`.

## Evaluators

| Evaluator | Measure | FAIL when | Threshold source |
| --- | --- | --- | --- |
| `round-trip-completed` | `phase-sequence-time` | absent or later than `time_limit` | Acceptance (`54 s`) |
| `outbound-passed-corner` | `phase-entered` (`outbound-corner`) | absent | Scenario region `corner` |
| `outbound-reached-far-region` | `phase-entered` (`outbound`) | absent | Scenario region `far-region` |
| `return-corner-backward-travel` | `phase-motion-mode` (`return-corner`) | net body-backward fraction below threshold or unwrapped yaw deviation exceeds `heading_tolerance_deg` | `min_backward_fraction` (`0.8`) and `heading_tolerance_deg` (`30°`) |
| `return-backward-travel` | `phase-motion-mode` (`return`) | net body-backward fraction below threshold or unwrapped yaw deviation exceeds `bend_heading_tolerance_deg` | `min_backward_fraction` (`0.8`) and `bend_heading_tolerance_deg` (`120°`) |
| `round-trip-route-limit` | `max-distance-from-route` | greater than `lateral_limit` | World clear width and robot profile `width` |
| `round-trip-wall-contact` | `wall-contacts` | the list is not empty | Real-geometry contact against walls |
| `round-trip-fall` | `min-base-height` | less than `fall_height` | Configuration profile `locomotion.fall_base_height` |

## Acceptance

| Parameter | Value | Source |
| --- | --- | --- |
| `command_speed` | 0.5 m/s | Reference speed for `time_limit`; no command is sent to the robot |
| `time_limit` | `4 × route_length ÷ command_speed + 10 s` | `54 s` for `route_length` `5.5 m` (allows stop-and-reverse transition and slower backward locomotion through the bend) |
| `heading_tolerance_deg` | `30°` | Acceptance (maximum unwrapped yaw deviation from outbound arrival heading across `far-region` and the straight north arm) |
| `bend_heading_tolerance_deg` | `120°` | Acceptance (`90°` bend steering plus `30°` tolerance from return corner entry to `return-region`) |
| `min_backward_fraction` | `0.8` | Acceptance (minimum net backward / horizontal path ratio on each return phase) |
| `movement_deadband` | `0.005 m` | Acceptance (anchor-based deadband ignoring sub-5 mm jitter while preserving slow steady walking) |
| `wall_clearance` | 0.05 m humanoid, 0.10 m quadruped | Robot class |
| `lateral_limit` | `clear_width ÷ 2 − robot_width ÷ 2` | World and robot profile |
| `fall_height` | `locomotion.fall_base_height` | Selected configuration profile |
| Start | exact nominal pose at `spawn-west` | No offset |

Preconditions, checked before any trial and giving `UNSUPPORTED` when unmet:
`fits_width`, `configuration_offered`, `scenario_supported` (the robot
manifest's `scenarios` list names `walk-corner-backward-return`), and
`simulator_declared`.

## How the robot is driven

This scenario omits `command`: the runner sends no velocity or steering command
from the scenario. The robot adapter drives the robot its own way (for example
forward navigation followed by reverse velocity and steering commands). Only
the observed outcome is graded.

## Relation to sibling scenarios

This scenario is distinct from
[`walk-corner-turn-return`](../walk-corner-turn-return/README.md) (which
requires an approximately 180-degree turnaround inside `turn-region` and forward
return) and from
[`walk-hallway-backward-return`](../walk-hallway-backward-return/README.md)
(straight hallway with no bend). A passing one-way run, straight
backward-return run, or corner turnaround-return run does not establish corner
backward-return capability. It reuses the same
`livingproof-scenario-parameters/0.2` format and phase model without schema or
simulator changes.

## Status

Catalog conformance tests cover schema validation, region containment inside
`hallway-corner` 0.3.0, reference validation, and JavaScript and Python
parameter parity. Evaluator checks live in `livingproof-evaluator-scenario`
using the generic multi-phase engine. Robot adapters do not yet declare
`walk-corner-backward-return` support, and no robot `PASS` is claimed. Real
simulated runs across Unitree G1, Unitree Go1, and Booster T1 (including honest
`FAIL` results when Run Integrity passes) will be tracked in
`release-qualification`.
