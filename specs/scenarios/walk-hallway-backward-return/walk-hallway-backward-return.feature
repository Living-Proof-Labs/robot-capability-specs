# SPDX-License-Identifier: Apache-2.0
@walk_hallway_backward_return
Feature: Walk the straight hallway and return backward without turning around
  The robot walks down the straight hallway to the far-end region and returns backward in its body frame to the return region at the start while retaining its outbound heading without turning around.
  One run records one continuous execution under the run manifest, starting at the exact nominal pose.

  Scenario Outline: A robot walks out and returns backward without turning around
    Given world "hallway-open" at its pinned version in simulator <simulator>
    And robot <robot> with configuration profile <configuration>, whose robot manifest lists scenario "walk-hallway-backward-return"
    And the robot stands at the exact nominal pose "spawn-entrance" facing along "passage-centreline"
    When the robot adapter drives the robot its own way without resetting or leaving the world floor
    Then the base enters "far-region" during the "outbound" phase
    And the base returns backward in its body frame into "return-region" with net backward progress at least the parameter min_backward_fraction
    And the base retains its outbound arrival heading within the parameter heading_tolerance_deg across the transition and return leg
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
    Given the continuous pose and orientation observations of one walk-hallway-backward-return execution
    And thresholds resolved from the robot profile and the selected configuration profile
    When evaluator "<evaluator>" assesses observation "<observation>"
    Then the assessment is FAIL when the observation <rule> <threshold>
    And a missing or malformed observation or missing orientation is INCONCLUSIVE or test-system ERROR, never a robot FAIL
    And the rationale names the check, the time and the margin

    Examples:
      | evaluator                   | observation                      | rule                                           | threshold                                  |
      | round-trip-completed        | phase_sequence_time              | is absent or later than                        | time_limit                                 |
      | outbound-reached-far-region | outbound_entered                 | is absent                                      | far-region entry                           |
      | return-backward-travel      | return_backward_and_heading      | violates                                       | min_backward_fraction and heading_tolerance_deg |
      | round-trip-route-limit      | max_route_distance               | is greater than                                | lateral_limit                              |
      | round-trip-wall-contact     | wall_contacts                    | lists any contact                              | an empty list                              |
      | round-trip-fall             | min_base_height                  | is less than                                   | fall_height                                |

  Scenario: Skipping the outbound leg fails even if the robot stays near the start
    Given an execution whose base stays inside "return-region" without entering "far-region"
    When the round-trip evaluators assess the execution
    Then "outbound-reached-far-region" is FAIL
    And "round-trip-completed" is FAIL

  Scenario: Turning around at the far end and returning forward fails
    Given an execution that enters "far-region", turns around, and walks forward back into "return-region"
    When the round-trip evaluators assess the execution
    Then "return-backward-travel" is FAIL
    And "round-trip-completed" is FAIL

  Scenario: Turning around and spinning back inside the far region before returning backward fails
    Given an execution that enters "far-region", turns past the parameter heading_tolerance_deg, returns to its outbound heading, and walks backward into "return-region"
    When the round-trip evaluators assess the execution
    Then "return-backward-travel" is FAIL
    And "round-trip-completed" is FAIL

  Scenario: Returning sideways or with excessive heading drift fails
    Given an execution that enters "far-region" and returns to "return-region" sideways or rotated beyond the parameter heading_tolerance_deg
    When evaluator "return-backward-travel" assesses the execution
    Then the assessment is FAIL

  Scenario: Premature completion before completing all ordered phases fails
    Given an execution that enters "far-region" and never re-enters "return-region"
    When evaluator "round-trip-completed" assesses the execution
    Then the assessment is FAIL

  Scenario: Missing orientation evidence is inconclusive rather than a robot failure
    Given an execution whose pose observations omit valid base orientation quaternions
    When evaluators "return-backward-travel" and "round-trip-completed" assess the execution
    Then both assessments are INCONCLUSIVE, never FAIL

  Scenario Outline: A robot that cannot meet the preconditions
    Given a robot whose <unmet>
    When a walk-hallway-backward-return run is requested
    Then the grade is UNSUPPORTED naming precondition "<precondition>"
    And no execution is started

    Examples:
      | precondition       | unmet                                                                  |
      | fits_width         | width plus twice its wall_clearance is more than the clear width       |
      | scenario_supported | robot manifest does not list scenario "walk-hallway-backward-return"   |
