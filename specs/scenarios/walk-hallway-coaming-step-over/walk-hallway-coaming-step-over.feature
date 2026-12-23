# SPDX-License-Identifier: Apache-2.0
@walk_hallway_coaming_step_over
Feature: Step over the 30 cm submarine-doorway coaming
  Real-world situation: a raised coaming (sill) about 0.30 m high and 0.10 m thick across a doorway, like the watertight doors and hatches of ships, submarines and flood-protected plant rooms, which a person steps over.
  The robot walks the straight hallway from the entrance to the exit and deals with this one feature on the way.
  One run records one continuous execution under the run manifest, starting at the exact nominal pose.

  Scenario Outline: A robot completes walk-hallway-coaming-step-over
    Given world "hallway-open" at its pinned version in simulator <simulator>
    And robot <robot> with configuration profile <configuration>, whose robot manifest lists scenario "walk-hallway-coaming-step-over"
    And the robot stands at the exact nominal pose "spawn-entrance" facing along "passage-centreline"
    When the robot adapter drives the robot its own way without resetting or leaving the world floor
    Then the base crosses "exit" within the parameter time_limit
    And the base passes beyond "coaming" in the direction of travel
    And no robot body touches "coaming"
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
    Given the continuous pose and contact observations of one walk-hallway-coaming-step-over execution
    And thresholds resolved from the robot profile and the selected configuration profile
    When evaluator "<evaluator>" assesses observation "<observation>"
    Then the assessment is FAIL when the observation <rule> <threshold>
    And a missing or malformed observation is INCONCLUSIVE or test-system ERROR, never a robot FAIL
    And the rationale names the check, the time and the margin

    Examples:
      | evaluator             | observation        | rule                    | threshold     |
      | hallway-exit-reached  | exit_crossing_time | is absent or later than | time_limit    |
      | sill-crossed          | threshold_crossing | is absent               | the far face  |
      | sill-contact          | sill_contacts      | lists any contact       | an empty list |
      | hallway-lateral-limit | max_route_distance | is greater than         | lateral_limit |
      | hallway-wall-contact  | wall_contacts      | lists any contact       | an empty list |
      | hallway-fall          | min_base_height    | is less than            | fall_height   |

  Scenario: Stopping before the sill fails
    Given an execution whose base never passes beyond "coaming"
    When evaluator "sill-crossed" assesses the execution
    Then the assessment is FAIL

  Scenario: Touching the sill fails even when the robot reaches the exit
    Given an execution that reaches "exit" but records a contact with "coaming"
    When evaluator "sill-contact" assesses the execution
    Then the assessment is FAIL

  Scenario: Missing contact evidence is inconclusive rather than a pass
    Given an execution whose observations omit readable contacts
    When the contact evaluators assess the execution
    Then the assessment is INCONCLUSIVE, never PASS

  Scenario Outline: A robot that cannot meet the preconditions
    Given a robot whose <unmet>
    When a walk-hallway-coaming-step-over run is requested
    Then the grade is UNSUPPORTED naming precondition "<precondition>"
    And no execution is started

    Examples:
      | precondition       | unmet                                                                    |
      | fits_width         | width plus twice its wall_clearance is more than the clear width         |
      | scenario_supported | robot manifest does not list scenario "walk-hallway-coaming-step-over" |
