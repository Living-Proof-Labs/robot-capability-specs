# SPDX-License-Identifier: Apache-2.0
@walk_hallway_turn_return
Feature: Walk the straight hallway, turn around, and return
  The robot walks down the straight hallway to the far-end turn region, rotates approximately a half turn inside that region, and walks forward back to the return region at the start.
  One run records one continuous execution under the run manifest, starting at the exact nominal pose.

  Scenario Outline: A robot walks out, turns around, and returns forward
    Given world "hallway-open" at its pinned version in simulator <simulator>
    And robot <robot> with configuration profile <configuration>, whose robot manifest lists scenario "walk-hallway-turn-return"
    And the robot stands at the exact nominal pose "spawn-entrance" facing along "passage-centreline"
    When the robot adapter drives the robot its own way without resetting or leaving the world floor
    Then the base enters "turn-region" during the "outbound" phase
    And the base rotates inside "turn-region" by approximately a half turn within the parameter turn_tolerance_deg to face the return direction
    And the base travels forward in its body frame into "return-region" with net forward progress at least the parameter min_forward_fraction
    And the ordered phases complete within the parameter time_limit
    And the base stays within the parameter lateral_limit of "passage-centreline" across the whole round trip
    And no robot body touches a wall across the whole round trip
    And the base height stays at or above the parameter fall_height across the whole round trip

    Examples:
      | simulator | robot       | configuration |
      | MuJoCo    | unitree-g1  | playground    |
      | MuJoCo    | unitree-go1 | playground    |
      | MuJoCo    | booster-t1  | playground    |

  Scenario Outline: The verifier assesses each trial with the round-trip evaluators
    Given the continuous pose and orientation observations of one walk-hallway-turn-return execution
    And thresholds resolved from the robot profile and the selected configuration profile
    When evaluator "<evaluator>" assesses observation "<observation>"
    Then the assessment is FAIL when the observation <rule> <threshold>
    And a missing or malformed observation or missing orientation is INCONCLUSIVE or test-system ERROR, never a robot FAIL
    And the rationale names the check, the time and the margin

    Examples:
      | evaluator                   | observation                 | rule                               | threshold            |
      | round-trip-completed        | phase_sequence_time         | is absent or later than            | time_limit           |
      | outbound-reached-turn-region | outbound_entered            | is absent                          | turn-region entry    |
      | turnaround-completed        | turnaround_heading_change   | does not turn inside turn-region   | turn_tolerance_deg   |
      | return-forward-travel       | return_forward_fraction     | is below                           | min_forward_fraction |
      | round-trip-route-limit      | max_route_distance          | is greater than                    | lateral_limit        |
      | round-trip-wall-contact     | wall_contacts               | lists any contact                  | an empty list        |
      | round-trip-fall             | min_base_height             | is less than                       | fall_height          |

  Scenario: Skipping the outbound leg fails even if the robot stays near the start
    Given an execution whose base stays inside "return-region" without entering "turn-region"
    When the round-trip evaluators assess the execution
    Then "outbound-reached-turn-region" is FAIL
    And "round-trip-completed" is FAIL

  Scenario: Turning around at the start instead of inside the far-end turn region fails
    Given an execution that rotates at the start and does not rotate inside "turn-region"
    When evaluator "turnaround-completed" assesses the execution
    Then the assessment is FAIL

  Scenario: Returning backward without turning around fails
    Given an execution that enters "turn-region" and travels back into "return-region" without turning around
    When the round-trip evaluators assess the execution
    Then "turnaround-completed" is FAIL
    And "return-forward-travel" is FAIL

  Scenario: Premature completion before completing all ordered phases fails
    Given an execution that reaches "turn-region" and turns around but never re-enters "return-region"
    When evaluator "round-trip-completed" assesses the execution
    Then the assessment is FAIL

  Scenario: Missing orientation evidence is inconclusive rather than a robot failure
    Given an execution whose pose observations omit valid base orientation quaternions
    When evaluators "turnaround-completed" and "return-forward-travel" assess the execution
    Then both assessments are INCONCLUSIVE, never FAIL

  Scenario Outline: A robot that cannot meet the preconditions
    Given a robot whose <unmet>
    When a walk-hallway-turn-return run is requested
    Then the grade is UNSUPPORTED naming precondition "<precondition>"
    And no execution is started

    Examples:
      | precondition       | unmet                                                            |
      | fits_width         | width plus twice its wall_clearance is more than the clear width |
      | scenario_supported | robot manifest does not list scenario "walk-hallway-turn-return" |
