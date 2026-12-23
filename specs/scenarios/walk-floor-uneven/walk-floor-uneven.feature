# SPDX-License-Identifier: Apache-2.0
@walk_floor_uneven
Feature: Walk across an uneven floor with scattered debris
  Real-world situation: walking through a factory, warehouse, or construction aisle with low uneven floor bumps/plates (0.02–0.03 m tall) and scattered low floor debris (0.06–0.08 m tall blocks) without kicking the debris, touching the walls, straying past the route limit, or falling.
  The robot starts at "spawn-entrance" and traverses to "exit" along "passage-centreline".
  One run records one continuous execution under the run manifest, starting at the exact nominal pose.

  Scenario Outline: A robot completes walk-floor-uneven
    Given world "floor-uneven" at its pinned version in simulator <simulator>
    And robot <robot> with configuration profile <configuration>, whose robot manifest lists scenario "walk-floor-uneven"
    And the robot stands at the exact nominal pose "spawn-entrance" facing along "passage-centreline"
    When the robot adapter drives the robot its own way without resetting or leaving the world floor
    Then the base crosses "exit" within the parameter time_limit
    And no robot body touches any floor debris obstacle
    And the base stays within the parameter lateral_limit of "passage-centreline"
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
    Given the continuous pose and contact observations of one walk-floor-uneven execution
    And thresholds resolved from the robot profile and the selected configuration profile
    When evaluator "<evaluator>" assesses observation "<observation>"
    Then the assessment is FAIL when the observation <rule> <threshold>
    And a missing or malformed observation is INCONCLUSIVE or test-system ERROR, never a robot FAIL
    And the rationale names the check, the time and the margin

    Examples:
      | evaluator             | observation        | rule                    | threshold     |
      | hallway-exit-reached  | exit_crossing_time | is absent or later than | time_limit    |
      | debris-contact        | debris_contacts    | lists any contact       | an empty list |
      | hallway-lateral-limit | max_route_distance | is greater than         | lateral_limit |
      | hallway-wall-contact  | wall_contacts      | lists any contact       | an empty list |
      | hallway-fall          | min_base_height    | is less than            | fall_height   |

  Scenario: Touching scattered floor debris fails even when the robot reaches the exit
    Given an execution that reaches "exit" but records a contact with an obstacle debris block
    When evaluator "debris-contact" assesses the execution
    Then the assessment is FAIL

  Scenario Outline: A robot that cannot meet the preconditions
    Given a robot whose <unmet>
    When a walk-floor-uneven run is requested
    Then the grade is UNSUPPORTED naming precondition "<precondition>"
    And no execution is started

    Examples:
      | precondition       | unmet                                                             |
      | fits_width         | width plus twice its wall_clearance is more than the clear width  |
      | scenario_supported | robot manifest does not list scenario "walk-floor-uneven" |
