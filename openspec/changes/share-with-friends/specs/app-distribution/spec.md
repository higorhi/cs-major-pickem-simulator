# Spec Delta

## Purpose

Defines how the simulator is packaged and delivered to friends as a single file they run locally, how they know which version they have, and how their saved picks survive restarts and updates.

## ADDED Requirements

### Requirement: Single-file release
The release build SHALL produce one HTML file with a stable file name that runs by double-clicking it, with no server, installation or other files, after the automated tests pass.

#### Scenario: Release build
- **WHEN** the maintainer runs the release command and all tests pass
- **THEN** one HTML file is written with the stable release name and opens from disk with every feature working

#### Scenario: Failing tests block the release
- **WHEN** any automated test fails
- **THEN** no release file is written and the failure is reported

### Requirement: Works offline
The release file SHALL work without an internet connection, including team logos.

#### Scenario: No network
- **WHEN** a friend opens the release file with the network disabled
- **THEN** all pages, simulations and team logos display normally

### Requirement: Version and data snapshot visible
The app SHALL show its version and build date, and the data it ships with: rating snapshot dates per stage and how far shipped results go (e.g. “results through Stage 2, round 3”).

#### Scenario: Checking the version
- **WHEN** a friend opens the About section
- **THEN** it shows the version, build date and the results-through note for each stage

### Requirement: What’s new
The app SHALL provide a permanent What’s new page in the app menu. Hosted and offline builds SHALL embed Git history reachable from the exact build commit and show original non-merge commit subjects. The app SHALL show a dismissible update notice once per newer build, keyed by commit ID.

#### Scenario: Publish a commit
- **WHEN** a build containing a new non-merge commit is published
- **THEN** its commit subject appears automatically in What’s new

#### Scenario: Read a commit with more detail
- **WHEN** a commit on the What’s new page has a non-empty body
- **THEN** its subject, date and short SHA appear in one row with a chevron, and expanding the row reveals the body with its line breaks preserved
- **AND** commits without a body have no disclosure

#### Scenario: Skip builds
- **WHEN** a user opens a newer build after missing one or more updates
- **THEN** the notice shows the commits added since the browser’s last seen build, including changes brought in by merges
- **AND** reopening the same build or a known older build does not repeat the notice

#### Scenario: Open the app without a recognized build marker
- **WHEN** the browser has no recognized earlier build
- **THEN** the notice shows the newest non-merge commit and links to the full history

#### Scenario: Revisit the history
- **WHEN** a user opens What’s new from the menu after dismissing the notice
- **THEN** they can read the full commit history with interface labels in the selected language

### Requirement: Saved picks survive restarts and updates
A friend’s cards, entered results and settings SHALL persist across browser restarts and when the release file is replaced by a newer one at the same location, in current Chrome, Safari and Firefox.

#### Scenario: Reopening the next day
- **WHEN** a friend fills in cards, closes the browser and opens the same file the next day
- **THEN** their cards and entered results are still there

#### Scenario: Replacing the file with an update
- **WHEN** a friend replaces the release file with a newer release under the same name and location
- **THEN** their saved data is still there and upgraded to the new version

### Requirement: Saved-data guidance
On first run the app SHALL explain, in one short dismissible note, that picks are saved in this browser on this computer and that clearing browsing data, using a different browser or moving the file may lose them.

#### Scenario: First run
- **WHEN** a friend opens the app for the first time in a browser
- **THEN** the saved-data note is shown once

### Requirement: Storage unavailable warning
When the browser cannot save data (for example a private window or blocked storage), the app SHALL show a persistent warning that changes will be lost when the window closes.

#### Scenario: Private window
- **WHEN** the app is opened in a browser mode where saving fails
- **THEN** a visible warning says changes will not be kept

### Requirement: Results ship with each release
Each release SHALL include the real results known when it was built. Results a friend entered themselves SHALL be kept; where they conflict with shipped results, shipped results win and the friend is told which entries were replaced.

#### Scenario: Update with new results
- **WHEN** a friend who entered round-1 results by hand opens a release that ships rounds 1–2
- **THEN** rounds 1–2 show as shipped real results and any differing entries of theirs are reported as replaced
