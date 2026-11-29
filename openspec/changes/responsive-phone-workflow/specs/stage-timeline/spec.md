# Spec Delta

## ADDED Requirements

### Requirement: Narrow-screen timeline comparison
On narrow screens, the timeline SHALL expose all reached and unreached moments and identify the selected one. On My picks, users SHALL be able to select two reached moments for comparison and return to Live using tap or keyboard controls without requiring drag.

#### Scenario: Compare two completed moments
- **WHEN** a phone user starts a comparison and taps two reached timeline points
- **THEN** My picks compares those snapshots and identifies the destination moment; returning to Live clears the comparison

### Requirement: Narrow-screen real-result entry
At supported phone widths, the timeline's results panel SHALL present round matches and winner controls within the available width. It SHALL clearly identify that it records real results and allow recording or correcting eligible results without dragging, zooming, or scrolling the page sideways. Official results SHALL remain read-only.

#### Scenario: Record a real winner after trying a what-if
- **WHEN** a user tries a what-if, opens Enter results from the timeline, and selects a real winner
- **THEN** the real winner is saved, bracket and My picks use the updated real data according to the viewing moment, and completing the round advances the stage's reached progress

#### Scenario: Correct an earlier result on a phone
- **WHEN** a user changes an eligible earlier result in the results panel on a phone
- **THEN** the correction and any invalidated later results follow the existing correction rules, and the user can return to the stage without losing their card edits
