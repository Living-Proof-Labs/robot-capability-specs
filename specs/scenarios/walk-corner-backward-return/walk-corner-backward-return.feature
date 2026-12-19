# SPDX-License-Identifier: Apache-2.0
@walk_corner_backward_return
Feature: Walk around the corner hallway and return backward without turning around
  The robot walks down the west arm through the corner and up the north arm to the far-end region, then returns backward in its body frame back through the corner and along the west arm to the return region at the start, steering through the bend without turning around at the far end.
  One run records one continuous execution under the run manifest, starting at the exact nominal pose.

  Scenario Outline: A robot walks around the corner and returns backward without turning around
    Given world "hallway-corner" at its pinned version in simulator <simulator>
    And robot <robot> with configuration profile <configuration>, whose robot manifest lists scenario "walk-corner-backward-return"
    And the robot stands at the exact nominal pose "spawn-west" facing along "route-forward"
    When the robot adapter drives the robot its own way without resetting or leaving the world floor
    Then the base enters "corner" during the "outbound-corner" phase
    And the base enters "far-region" during the "outbound" phase
    And the base travels backward in its body frame from "far-region" back into "corner" with net backward progress at least the parameter min_backward_fraction and heading deviation at most the parameter heading_tolerance_deg
    And the base steers backward in its body frame through "corner" and along the west arm into "return-region" with net backward progress at least the parameter min_backward_fraction and heading deviation at most the parameter bend_heading_tolerance_deg
    And the ordered phases complete within the parameter time_limit
    And the base stays within the parameter lateral_limit of "route-forward" across the whole round trip
    And no robot body touches a wall across the whole round trip
    And the base height stays at or above the parameter fall_height across the whole round trip

    Examples:
      | simulator | robot       | configuration |
      | MuJoCo    | unitree-g1  | playground    |
      | MuJoCo    | unitree-go1 | playground    |
      | MuJoCo    | booster-t1  | playground    |

  Scenario Outline: The verifier assesses each trial with the corner backward round-trip evaluators
    Given the continuous pose and orientation observations of one walk-corner-backward-return execution
    And thresholds resolved from the robot profile and the selected configuration profile
    When evaluator "<evaluator>" assesses observation "<observation>"
    Then the assessment is FAIL when the observation <rule> <threshold>
    And a missing or malformed observation or missing orientation is INCONCLUSIVE or test-system ERROR, never a robot FAIL
    And the rationale names the check, the time and the margin

    Examples:
      | evaluator                     | observation                         | rule                    | threshold                                              |
      | round-trip-completed          | phase_sequence_time                 | is absent or later than | time_limit                                             |
      | outbound-passed-corner        | outbound_corner_entered             | is absent               | corner entry                                           |
      | outbound-reached-far-region   | outbound_entered                    | is absent               | far-region entry                                       |
      | return-corner-backward-travel | return_corner_backward_and_heading  | violates                | min_backward_fraction and heading_tolerance_deg        |
      | return-backward-travel        | return_backward_and_bend_heading    | violates                | min_backward_fraction and bend_heading_tolerance_deg   |
      | round-trip-route-limit        | max_route_distance                  | is greater than         | lateral_limit                                          |
      | round-trip-wall-contact       | wall_contacts                       | lists any contact       | an empty list                                          |
      | round-trip-fall               | min_base_height                     | is less than            | fall_height                                            |

  Scenario: Skipping the outbound leg fails even if the robot stays near the start
    Given an execution whose base stays inside "return-region" without entering "corner" or "far-region"
    When the corner backward round-trip evaluators assess the execution
    Then "outbound-passed-corner" is FAIL
    And "outbound-reached-far-region" is FAIL
    And "round-trip-completed" is FAIL

  Scenario: Skipping the corner on the outbound leg fails even if the corner is entered while returning
    Given an execution that reaches "far-region" without entering "corner" first, then enters "corner" while returning to "return-region"
    When the corner backward round-trip evaluators assess the execution
    Then "outbound-reached-far-region" is FAIL
    And "round-trip-completed" is FAIL

  Scenario: Skipping the corner on the return leg fails
    Given an execution that enters "corner" and "far-region" and reaches "return-region" without re-entering "corner"
    When the corner backward round-trip evaluators assess the execution
    Then "return-corner-backward-travel" is FAIL
    And "round-trip-completed" is FAIL

  Scenario: Turning around at the far end and returning forward fails
    Given an execution that enters "far-region", turns around, and walks forward back into "corner" and "return-region"
    When the corner backward round-trip evaluators assess the execution
    Then "return-corner-backward-travel" is FAIL
    And "round-trip-completed" is FAIL

  Scenario: Turning around and spinning back inside the far region before returning backward fails
    Given an execution that enters "far-region", turns past the parameter heading_tolerance_deg, returns to its outbound heading, and walks backward into "corner" and "return-region"
    When the corner backward round-trip evaluators assess the execution
    Then "return-corner-backward-travel" is FAIL
    And "round-trip-completed" is FAIL

  Scenario: Keeping yaw globally frozen and sliding sideways down the west arm fails
    Given an execution that returns backward to "corner" and moves sideways into "return-region" without steering through the bend
    When evaluator "return-backward-travel" assesses the execution
    Then the assessment is FAIL

  Scenario: Turning around or spinning the long way around inside the corner fails
    Given an execution that returns backward to "corner" and rotates past the parameter bend_heading_tolerance_deg before entering "return-region"
    When evaluator "return-backward-travel" assesses the execution
    Then the assessment is FAIL

  Scenario: Turning to walk forward down the west arm after reaching the corner fails
    Given an execution that returns backward to "corner" and walks forward down the west arm into "return-region"
    When evaluator "return-backward-travel" assesses the execution
    Then the assessment is FAIL

  Scenario: Premature completion before completing all ordered phases fails
    Given an execution that reaches "far-region" and re-enters "corner" without entering "return-region"
    When evaluator "round-trip-completed" assesses the execution
    Then the assessment is FAIL

  Scenario: Missing orientation evidence is inconclusive rather than a robot failure
    Given an execution whose pose observations omit valid base orientation quaternions
    When evaluators "return-corner-backward-travel", "return-backward-travel", and "round-trip-completed" assess the execution
    Then all three assessments are INCONCLUSIVE, never FAIL

  Scenario Outline: A robot that cannot meet the preconditions
    Given a robot whose <unmet>
    When a walk-corner-backward-return run is requested
    Then the grade is UNSUPPORTED naming precondition "<precondition>"
    And no execution is started

    Examples:
      | precondition       | unmet                                                               |
      | fits_width         | width plus twice its wall_clearance is more than the clear width    |
      | scenario_supported | robot manifest does not list scenario "walk-corner-backward-return" |
