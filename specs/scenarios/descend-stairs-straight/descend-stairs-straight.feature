# SPDX-License-Identifier: Apache-2.0
@descend_stairs_straight
Feature: Descend a straight flight of stairs
  Real-world situation: descending a straight building or factory flight of stairs (four 0.17 m risers, 0.28 m treads) from a 0.68 m elevated landing back down to the ground floor.
  The robot starts at "spawn-top" and traverses to "end-bottom" along "route-down".
  One run records one continuous execution under the run manifest, starting at the exact nominal pose.

  Scenario Outline: A robot completes descend-stairs-straight
    Given world "stairs-straight" at its pinned version in simulator <simulator>
    And robot <robot> with configuration profile <configuration>, whose robot manifest lists scenario "descend-stairs-straight"
    And the robot stands at the exact nominal pose "spawn-top" facing along "route-down"
    When the robot adapter drives the robot its own way without resetting or leaving the world floor
    Then the base crosses "end-bottom" within the parameter time_limit
    And the base stays within the parameter lateral_limit of "route-down"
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
    Given the continuous pose and contact observations of one descend-stairs-straight execution
    And thresholds resolved from the robot profile and the selected configuration profile
    When evaluator "<evaluator>" assesses observation "<observation>"
    Then the assessment is FAIL when the observation <rule> <threshold>
    And a missing or malformed observation is INCONCLUSIVE or test-system ERROR, never a robot FAIL
    And the rationale names the check, the time and the margin

    Examples:
      | evaluator             | observation        | rule                    | threshold     |
      | hallway-exit-reached  | exit_crossing_time | is absent or later than | time_limit    |
      | hallway-lateral-limit | max_route_distance | is greater than         | lateral_limit |
      | hallway-wall-contact  | wall_contacts      | lists any contact       | an empty list |
      | hallway-fall          | min_base_height    | is less than            | fall_height   |

  Scenario: Falling during descent fails
    Given an execution whose base height drops below fall_height while descending
    When evaluator "hallway-fall" assesses the execution
    Then the assessment is FAIL

  Scenario Outline: A robot that cannot meet the preconditions
    Given a robot whose <unmet>
    When a descend-stairs-straight run is requested
    Then the grade is UNSUPPORTED naming precondition "<precondition>"
    And no execution is started

    Examples:
      | precondition       | unmet                                                             |
      | fits_width         | width plus twice its wall_clearance is more than the clear width  |
      | scenario_supported | robot manifest does not list scenario "descend-stairs-straight" |
