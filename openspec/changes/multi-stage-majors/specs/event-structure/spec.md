# Spec Delta

## Purpose

Describes how a Major and its stages are represented so the simulator can load any event, show any of its stages, and add future Majors as data without code changes.

## ADDED Requirements

### Requirement: Event is a list of stages
An event SHALL consist of a name, a shared team list (name and logo per team) and an ordered list of stages. Each stage SHALL declare an id, a display label, a type (`swiss` or `playoffs`) and its participating teams in seed order.

#### Scenario: Singapore loads with four stages
- **WHEN** the Singapore 2026 event is loaded
- **THEN** it exposes the stages Stage 1, Stage 2, Stage 3 and Playoffs in that order, with types swiss, swiss, swiss and playoffs

#### Scenario: Stage references a team not in the event
- **WHEN** a stage lists a team that is not in the event’s team list
- **THEN** the event fails to load with an error naming the stage and the unknown team

### Requirement: Stage team counts are validated
A Swiss stage SHALL have exactly 16 teams and a playoff stage exactly 8, with no duplicates.

#### Scenario: Swiss stage with 15 teams
- **WHEN** a Swiss stage lists 15 teams
- **THEN** the event fails to load with an error naming the stage and the expected count

### Requirement: Each stage has its own rating snapshot
Each stage SHALL carry the VRS points and HLTV points used for its simulations, with the date of each snapshot. Both snapshots SHALL be the latest editions published before the stage’s first match, so a stage’s simulations and auto-fill never use ratings that include its own results.

#### Scenario: Ratings differ between stages
- **WHEN** a team appears in Stage 1 and Stage 2 with different snapshots
- **THEN** each stage’s simulations use that stage’s own VRS and HLTV values

#### Scenario: Ratings dated after the stage starts
- **WHEN** a stage starting on Nov 24 lists VRS ratings dated Nov 27
- **THEN** the event fails to load with an error naming the stage, the ranking and both dates

#### Scenario: Snapshot dates are shown
- **WHEN** the user views a stage’s About section
- **THEN** the VRS and HLTV snapshot dates for that stage are displayed

### Requirement: Manual adjustments are event-wide with per-stage overrides
Manual Elo adjustments SHALL be set once per team for the whole event and apply in every stage that team plays. A stage MAY override a team’s adjustment; the override applies only to that stage.

#### Scenario: Adjustment carries into the next stage
- **WHEN** the user sets Astralis to −30 while viewing Stage 2 and then opens Stage 3
- **THEN** Astralis is −30 in Stage 3 as well

#### Scenario: Stage override
- **WHEN** the user overrides NAVI to +40 for the playoffs only
- **THEN** the playoffs use +40 for NAVI and every other stage keeps NAVI’s event-wide value

### Requirement: Team adjustments settings section
Manual adjustments SHALL be edited in a dedicated Team adjustments section of the Simulations & Model page, separate from the ratings table, showing each team’s event-wide value, any override for the current stage, and a way to clear an override.

#### Scenario: Override indicator
- **WHEN** a team has a stage override in the current stage
- **THEN** the section shows both the event-wide value and the override, and a control to clear the override

### Requirement: Stage status is derived from results
Each stage SHALL have a status of `upcoming`, `live` or `finished`, derived from its data rather than entered by hand: `upcoming` with no recorded results, `live` with at least one, `finished` when every match has a result.

#### Scenario: Status derived from results
- **WHEN** a Swiss stage has 12 of its 33 matches recorded
- **THEN** its status is `live`

#### Scenario: Placeholder stage without teams
- **WHEN** a stage’s participants are not yet known (e.g. Stage 3 before Stage 2 ends)
- **THEN** the stage is listed as `upcoming` with a message saying its teams are not set yet, and no simulation runs for it

### Requirement: Stage format rules are declared
Each Swiss stage SHALL declare its series-format rule: either Bo3 only for advancement and elimination matches (Bo1 otherwise), or Bo3 for every match. Playoff stages SHALL declare the series length per round.

#### Scenario: All-Bo3 Swiss stage
- **WHEN** a Swiss stage declares every match as Bo3
- **THEN** every simulated match in that stage is a best-of-three

#### Scenario: Singapore playoff formats
- **WHEN** the Singapore playoffs are simulated
- **THEN** quarterfinals and semifinals are Bo3 and the grand final is Bo5

### Requirement: Events are added as data
Adding a new event or stage SHALL require only a new or edited event data file and its inclusion in the page; no simulator code changes.

#### Scenario: Second event available
- **WHEN** a second event data file is included
- **THEN** it appears in the event dropdown and all its stages work with the same features
