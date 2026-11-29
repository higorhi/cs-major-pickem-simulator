# Spec Delta

## ADDED Requirements

### Requirement: Compare two reached timeline points
On My picks, the timeline SHALL support choosing two distinct reached points with a Compare control operable by tap or keyboard and with a pointer drag shortcut. The earlier point SHALL be the baseline and the later point the destination, regardless of selection order. The range SHALL be labeled, with both endpoints identifiable without relying on color. The destination SHALL remain the single viewing point.

#### Scenario: Drag over a range
- **WHEN** the user drags from Picks lock to After R4 and releases on that reached point
- **THEN** the timeline compares Picks lock with After R4 and selects After R4 as the viewing point
- **AND** moving the pointer before release previews the range without updating the cards or changing the viewing point

#### Scenario: Select with keyboard or touch
- **WHEN** the user activates Compare and chooses After R4 and then After R2 using the keyboard or taps
- **THEN** the timeline compares After R2 with After R4 and identifies the two endpoints

#### Scenario: Cancel a gesture or select an invalid endpoint
- **WHEN** a comparison gesture is canceled or ends on its start or on an unreached point
- **THEN** it does not commit a new range or trigger an unintended point navigation

### Requirement: Resume ordinary timeline navigation
An active range SHALL provide a Clear comparison action that keeps the destination selected and restores the default comparison. An ordinary click outside the two-point selection flow SHALL exit the range and select the clicked point. Range selection SHALL NOT carry across events or stages or change saved cards or real results.

#### Scenario: Clear a comparison
- **WHEN** the user clears Picks lock to After R4
- **THEN** After R4 remains the viewing point and the default comparison is After R3 to After R4

#### Scenario: Leave a range with a click
- **WHEN** a range is active and the user clicks After R2 without starting another comparison
- **THEN** After R2 becomes the viewing point and is compared with After R1

### Requirement: Live view without a selected period
With no period selected, My picks SHALL show Live using all real results entered so far, including unfinished rounds. Back to live SHALL clear any explicit range and return to that view. Explicit round selections SHALL use completed-round cutoffs.

#### Scenario: Return to live during round 3
- **WHEN** the user views After R2 and returns to Live after some R3 results were recorded
- **THEN** My picks includes those R3 results without labeling them as part of the After R2 snapshot
