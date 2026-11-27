# stage-timeline Specification

## Purpose

Gives each stage a visible timeline, from picks lock through every round to the final result, so the player always knows how far the real stage has gone, which moment they are looking at, and where to record new results.

## Requirements

### Requirement: Timeline under the stage switcher
Directly below the stage switcher, the selected stage SHALL show a timeline of its points: “Picks lock”, then “After round 1” … one point per completed round, ending with “Final”. Swiss stages have Picks lock, After R1–R4 and Final; playoffs have Picks lock, After QF, After SF and Final.

#### Scenario: Swiss timeline
- **WHEN** a Swiss stage is selected
- **THEN** the timeline shows Picks lock, After R1, After R2, After R3, After R4 and Final

#### Scenario: Playoff timeline
- **WHEN** the playoffs are selected
- **THEN** the timeline shows Picks lock, After QF, After SF and Final

### Requirement: Real progress is shown on the timeline
The timeline SHALL mark which points are reached by real results (every match of the rounds up to that point has a real result) and show the number of matches played out of the stage total.

#### Scenario: Live stage after two rounds
- **WHEN** all round 1 and 2 matches of a Swiss stage have real results
- **THEN** Picks lock, After R1 and After R2 are marked as reached and the summary reads “16 of 33 matches played”

### Requirement: Viewing point
Exactly one reached point SHALL be the viewing point. It defaults to the latest reached point and drives every page: real results after the viewing point are hidden and simulated. Unreached points cannot be selected.

#### Scenario: Looking back
- **WHEN** the user selects “After R4” on a finished stage
- **THEN** My picks, Bracket and Odds all show the stage with rounds 1–4 as real and round 5 simulated, without any other control

#### Scenario: Future point
- **WHEN** the user clicks “After R4” while only round 2 is complete
- **THEN** nothing changes and the point explains that round 3 results are needed first

#### Scenario: Default point
- **WHEN** the user opens a live stage
- **THEN** the viewing point is the latest reached point

### Requirement: Enter results from the timeline
When the stage has teams and is not finished, the timeline SHALL offer “Enter round N results” for the first incomplete round. It opens a panel listing that round’s matches, each with its two teams and series length, where clicking a team records it as the real winner. The panel SHALL also let the user correct results of earlier rounds.

#### Scenario: Recording round 3
- **WHEN** the user opens “Enter round 3 results” and clicks the winner of each match
- **THEN** each result is saved, the simulations re-run, and once all round 3 matches are recorded the timeline reaches “After R3” and the button becomes “Enter round 4 results”

#### Scenario: Correcting an earlier round
- **WHEN** the user changes a round 1 result in the panel
- **THEN** later results whose pairings no longer exist are removed and the panel says how many

#### Scenario: Shipped results
- **WHEN** a result comes with the event data
- **THEN** it is shown as official in the panel and cannot be changed there

### Requirement: Bracket shortcut for results
Clicking a team in the Bracket page while “record real results” is chosen there SHALL record that team as the real winner, with the same rules as the results panel.

#### Scenario: Bracket click
- **WHEN** the user records a winner by clicking in the bracket
- **THEN** the results panel and the timeline reflect it immediately
