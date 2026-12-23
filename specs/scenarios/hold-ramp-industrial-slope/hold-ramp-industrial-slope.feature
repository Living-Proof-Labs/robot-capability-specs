# SPDX-License-Identifier: Apache-2.0
@hold_ramp_industrial_slope
Feature: Stop and hold position on an industrial 1:8 slope
  Real-world situation: pausing and holding position upright for 5 s on a steep industrial 1:8 (7.13 deg) ramp—for example waiting for a door, pedestrian, or forklift—without sliding, drifting, or falling, then continuing to the top exit.
  The robot starts at "spawn-bottom" and traverses to "end-top" along "route-up".
  One run records one continuous execution under the run manifest, starting at the exact nominal pose.

  Scenario Outline: A robot completes hold-ramp-industrial-slope
    Given world "ramp-industrial" at its pinned version in simulator <simulator>
    And robot <robot> with configuration profile <configuration>, whose robot manifest lists scenario "hold-ramp-industrial-slope"
    And the robot stands at the exact nominal pose "spawn-bottom" facing along "route-up"
    When the robot adapter drives the robot its own way without resetting or leaving the world floor
    Then the base crosses "end-top" within the parameter time_limit
    And the robot holds its position upright on "ramp-industrial" for at least the parameter hold_time
    And the base stays within the parameter lateral_limit of "route-up"
    And no robot body touches a wall
    And the base height stays at or above the parameter fall_height

    Examples:
      | simulator | robot       | configuration |
      | MuJoCo    | unitree-g1  | playground    |
      | MuJoCo    | unitree-go1 | playground    |
      | MuJoCo    | booster-t1  | playground    |
      | Gazebo    | unitree-g1  | playground    |
      | Gazebo    | unitree-go1 | playground    |
      | Gazebo    | booster-t1  | playground    |

  Scenario Outline: The verifier assesses each trial with the scenario evaluators
    Given the continuous pose and contact observations of one hold-ramp-industrial-slope execution
    And thresholds resolved from the robot profile and the selected configuration profile
    When evaluator "<evaluator>" assesses observation "<observation>"
    Then the assessment is FAIL when the observation <rule> <threshold>
    And a missing or malformed observation is INCONCLUSIVE or test-system ERROR, never a robot FAIL
    And the rationale names the check, the time and the margin

    Examples:
      | evaluator             | observation        | rule                    | threshold     |
      | hallway-exit-reached  | exit_crossing_time | is absent or later than | time_limit    |
      | slope-held            | slope_hold_time    | is less than            | hold_time     |
      | hallway-lateral-limit | max_route_distance | is greater than         | lateral_limit |
      | hallway-wall-contact  | wall_contacts      | lists any contact       | an empty list |
      | hallway-fall          | min_base_height    | is less than            | fall_height   |

  Scenario: Walking straight through without holding for 5 s fails
    Given an execution that crosses "end-top" without holding upright on "ramp-industrial" for 5 s
    When evaluator "slope-held" assesses the execution
    Then the assessment is FAIL

  Scenario Outline: A robot that cannot meet the preconditions
    Given a robot whose <unmet>
    When a hold-ramp-industrial-slope run is requested
    Then the grade is UNSUPPORTED naming precondition "<precondition>"
    And no execution is started

    Examples:
      | precondition       | unmet                                                             |
      | fits_width         | width plus twice its wall_clearance is more than the clear width  |
      | scenario_supported | robot manifest does not list scenario "hold-ramp-industrial-slope" |
