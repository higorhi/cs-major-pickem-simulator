# Spec Delta

## Purpose

Lets users share saved real match results across every stage of a Major so recipients can catch up and track their own Pick’Em cards.

## ADDED Requirements

### Requirement: Export all locally saved results for the selected Major
The simulator SHALL offer an offline download of one versioned JSON file containing all locally saved real results for the selected Major, independent of the active stage and viewing point. It SHALL exclude bundled-only results, other Majors, cards, settings, what-if pins and simulated outcomes.

#### Scenario: Export from a historical view
- **WHEN** a user exports from a historical view with locally saved results in multiple Swiss stages and playoffs
- **THEN** the file contains all those results, including partial rounds and inactive saved rows, even if they are not currently visible

#### Scenario: No locally saved results
- **WHEN** the user requests an export and the selected Major has only bundled results or no results
- **THEN** the simulator explains that there are no locally saved match results to export

### Requirement: Preview and validate a results file before import
The simulator SHALL validate the file type, version, event, stages and result records before accepting an import. A valid file SHALL show a preview of affected stages, additions, local winner replacements, and rows blocked by official results or held inactive. Nothing SHALL change before confirmation.

#### Scenario: Wrong Major or invalid file
- **WHEN** the user selects a file for another Major, a cards file, an unsupported version, malformed JSON or an invalid result record
- **THEN** the simulator explains the problem and does not change any saved data

#### Scenario: Cancel a preview
- **WHEN** the user previews a valid file and cancels
- **THEN** neither saved results nor the displayed stage state changes

### Requirement: Merge matching fixtures without overwriting official results
A confirmed import SHALL merge by stage, round and unordered pair of teams. A conflicting imported winner SHALL replace the local winner for the same fixture, except where an official result is authoritative. The import SHALL not delete unrelated local results or modify saved cards, settings, what-if drafts or other Majors.

#### Scenario: Correct one fixture and leave the rest alone
- **WHEN** a file specifies a different winner for a locally saved match, lists its teams in reverse order and omits other saved fixtures
- **THEN** the imported winner replaces the existing winner for that fixture and unlisted local results remain saved

#### Scenario: Official winner disagrees with the file
- **WHEN** an incoming row disagrees with the official winner for the same fixture
- **THEN** the official winner remains in effect and the import reports that the incoming row did not override it

#### Scenario: Reimport the same file
- **WHEN** the same file is imported twice with no changes in between
- **THEN** no duplicate fixtures are created and the second import does not change the results

### Requirement: Refresh the Major from imported real results
After applying an import, the simulator SHALL resolve the Major again and refresh its stage availability, timeline, pick statuses and available probabilities from the merged results. Saved rows whose fixtures do not currently exist SHALL remain inactive and SHALL NOT affect qualification, picks or probabilities until compatible.

#### Scenario: Catch up on a fresh browser
- **WHEN** a recipient imports a file that completes one Swiss stage and records part of the next
- **THEN** the next stage uses the resolved qualifiers, its live timeline and probabilities reflect its imported results where model data is available, and the results are restored on reload

#### Scenario: An earlier correction changes a later fixture
- **WHEN** an imported correction changes which teams play in a later round or stage
- **THEN** results for the old fixtures are reported as inactive, remain saved and stop affecting the live view and simulations

### Requirement: Report persistence failures
The simulator SHALL distinguish results saved for reload from any results that could be applied only for the current session. It SHALL NOT overwrite data written by a newer save format.

#### Scenario: Browser storage becomes unavailable during import
- **WHEN** one or more affected stages cannot be saved
- **THEN** the simulator identifies which stages were not saved and does not claim the entire import will survive reload
