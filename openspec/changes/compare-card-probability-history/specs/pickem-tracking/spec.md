# Spec Delta

## ADDED Requirements

### Requirement: Shared card probability history
My picks SHALL show a shared Chance over time chart when forecasts are supported and the current stage has at least two complete cards and two distinct reached points. It SHALL plot every complete card on the same fixed 0–100% scale, using its name, card color, and headline metric under the current forecast settings. It SHALL leave the existing per-card trends unchanged.

#### Scenario: Compare friends' complete cards
- **WHEN** a Swiss stage has reached After R1 and has two complete cards and one incomplete card
- **THEN** the chart compares only the two complete cards' chances of reaching the current target, on the same percentage scale
- **AND** selecting an active card does not filter the chart

#### Scenario: Compare playoff cards
- **WHEN** the playoff stage has two complete cards and two reached points
- **THEN** both lines show the headline chance of satisfying all playoff goals

#### Scenario: Not enough cards or history
- **WHEN** fewer than two cards are complete or Picks lock is the only reached point
- **THEN** the shared chart is not shown

### Requirement: Shared history uses reached snapshots
The shared chart SHALL show Picks lock through the latest reached point, including a distinct Live point when partial results exist beyond the last completed round. It SHALL mark the timeline's viewing point without filtering out later reached points. Pending forecasts SHALL appear as gaps with a pending readout, not as zeroes or interpolated values.

#### Scenario: Replay during a partial round
- **WHEN** After R2 is selected and there are real results from an unfinished R3
- **THEN** the chart marks After R2 and separately shows the Live R3 point, even while replaying
- **AND** the After R2 probabilities exclude the partial R3 results
- **AND** returning to Live moves the viewing marker to the Live point

#### Scenario: All entered results are in completed rounds
- **WHEN** Live has no partial results beyond the latest completed point
- **THEN** the chart marks that completed point and does not add a duplicate Live point

#### Scenario: History is recomputing
- **WHEN** a historical forecast is not yet available for the current settings and results
- **THEN** the chart labels it as pending, leaves a gap, and fills it when the correct forecast arrives

### Requirement: Inspect shared probabilities without navigating
The chart SHALL expose each reached point's labeled readout by mouse, touch and keyboard. It SHALL initially show the viewing point's readout. The readout SHALL list every plotted card by name with its probability or pending status and SHALL not rely on distinguishing line colors. Inspecting a point SHALL NOT change the selected timeline point or comparison.

#### Scenario: Lines overlap
- **WHEN** two cards have the same probability and a user inspects that point
- **THEN** both names and values appear separately in the readout

#### Scenario: Inspect a round on a phone or with the keyboard
- **WHEN** the user taps or uses the keyboard to inspect Picks lock while viewing After R2
- **THEN** the chart shows all cards' Picks lock values but keeps the timeline and ticket forecasts at After R2
