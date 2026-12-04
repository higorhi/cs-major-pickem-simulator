# bracket-drafts Specification

## Purpose

Keep named Swiss Bracket scenarios available for later use and compare how their assumed winners affect Pick’Em cards and team advancement.

## Requirements

### Requirement: Named Swiss draft library

Bracket SHALL provide separately saved named drafts per Swiss stage using stable team identities.

#### Scenario: Save and edit independently

- **WHEN** a viewer saves a working bracket, edits it and saves a new copy
- **THEN** both drafts appear in the same library with their own pins
- **AND** a named draft changes only through an explicit save or library action
- **AND** drafts remain available after reloading the app
- **AND** the regular Bracket view lets the viewer select, load, rename or delete a named draft without opening Compare drafts

#### Scenario: Toggle a saved draft in Bracket

- **WHEN** the viewer selects a named draft in Bracket
- **THEN** its winner assumptions load and the draft button stays selected
- **AND** selecting it again restores the working bracket from before selecting a draft
- **AND** editing or clearing pins marks the selected draft as unsaved while keeping it selected
- **AND** Save to draft updates the selected draft directly, or asks the viewer to choose a destination when no draft is selected
- **AND** deselecting or switching drafts asks before discarding unsaved pins

### Requirement: Compare up to three saved drafts

Bracket SHALL allow two or three distinct drafts to be selected at a time and compare them using the same recorded snapshot and model.

#### Scenario: Choose from the saved library

- **WHEN** the viewer opens Compare drafts with two or three saved drafts
- **THEN** all of them appear automatically
- **AND** with more than three saved drafts, the viewer chooses up to three using toggle buttons

#### Scenario: Inspect one upset

- **WHEN** two drafts differ in a pinned winner
- **THEN** the comparison shows the matchup with the two choices and the resulting effects on complete cards
- **AND** comparison columns show the saved draft names in dedicated headings that can wrap
- **AND** downstream fixture changes and team advancement are available in disclosures
- **AND** changing the selection leaves the working bracket and saved drafts intact

#### Scenario: A real result changes a saved path

- **WHEN** recorded results take precedence over a pin or invalidate a future fixture
- **THEN** the comparison identifies the affected assumption and uses only the effective results
- **AND** the stored draft retains the original assumption

#### Scenario: Partial and complete sides

- **WHEN** one or more drafts have unresolved fixtures
- **THEN** each draft shows score progress and target chance for each card
- **AND** an unfinished score states how many picks are still open
- **AND** model estimates assume the effective draft winners and apply to the remaining matches
- **AND** completed or decisively settled outcomes show 100% or 0% as applicable
- **AND** team advancement compares qualification status and chance across the selected drafts
- **AND** the change column compares the two percentage chances when available, and a three-draft comparison shows the spread from lowest to highest

#### Scenario: Use on a phone

- **WHEN** a viewer compares drafts on a narrow viewport
- **THEN** all selected drafts remain readable without horizontal scrolling
- **AND** the comparison is available in English and Brazilian Portuguese
