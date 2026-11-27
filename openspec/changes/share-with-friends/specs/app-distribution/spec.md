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
The first time a given version is opened, the app SHALL show a dismissible note summarising what changed in that version; it SHALL not reappear for the same version.

#### Scenario: New version opened
- **WHEN** a friend opens a newer release for the first time
- **THEN** a What’s new note appears once, and is not shown again after dismissal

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
