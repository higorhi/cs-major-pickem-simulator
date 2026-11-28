# Spec Delta

## Purpose

Lets the user move between events, the stages of an event and the two pages of a stage, with the current view reflected in the URL and each stage remembering its own cards and settings.

## ADDED Requirements

### Requirement: Stage switcher
The page SHALL show a stage switcher below the header listing every stage of the current event in order, each with its label and a status badge (Upcoming, Live or Finished). Exactly one stage is selected.

#### Scenario: Switching stage
- **WHEN** the user selects Stage 1 in the switcher
- **THEN** the Pick’Em panel, the bracket and the simulations all show Stage 1’s teams and data

#### Scenario: Status badges
- **WHEN** Stage 1 is finished, Stage 2 has some results and Stage 3 has none
- **THEN** the badges read Finished, Live and Upcoming respectively

### Requirement: Default stage
When no stage is specified, the simulator SHALL open the first `live` stage, else the first `upcoming` stage with known teams, else the last stage.

#### Scenario: Opening during Stage 2
- **WHEN** the user opens the simulator without a stage in the URL while Stage 2 is live
- **THEN** Stage 2 is selected

### Requirement: Event selection
When more than one event is available, the header SHALL show an event dropdown; changing it SHALL load that event at its default stage. With a single event the dropdown is hidden.

#### Scenario: One event
- **WHEN** only Singapore 2026 is included
- **THEN** no event dropdown is shown

### Requirement: Pages within a stage
Each stage SHALL offer the Scenario page and the Simulations & Model page, with the Pick’Em panel visible above both. The selected page SHALL persist when switching stages.

#### Scenario: Page kept across stages
- **WHEN** the user is on Simulations & Model for Stage 2 and switches to Stage 1
- **THEN** Simulations & Model for Stage 1 is shown

### Requirement: URL reflects the view
The URL SHALL encode event, stage and page (e.g. `#singapore-2026/stage-1/scenario`). Opening such a URL SHALL show that view; an unknown event or stage SHALL fall back to the defaults.

#### Scenario: Shared link
- **WHEN** the user opens `#singapore-2026/playoffs/lab`
- **THEN** the Singapore playoffs are shown on the Simulations & Model page

#### Scenario: Unknown stage in URL
- **WHEN** the URL names a stage that does not exist
- **THEN** the default stage of that event is shown and the URL is corrected

### Requirement: Per-stage persistence
Pick’Em cards, target, odds view, app-entered results and adjustment overrides SHALL be saved per event and stage. Event-wide manual adjustments SHALL be saved per event. Model settings (upsets level, HLTV scale mode), bracket count and display preferences SHALL be shared across stages and events.

#### Scenario: Cards stay with their stage
- **WHEN** the user edits a Stage 2 card, switches to Stage 1 and back
- **THEN** the edited Stage 2 card is still there and Stage 1 shows its own cards

#### Scenario: Upsets level shared
- **WHEN** the user moves the Upsets slider on Stage 2 and switches to Stage 3
- **THEN** Stage 3 uses the same upsets level

### Requirement: What-if draft autosave
Explicit bracket what-if pins SHALL be autosaved in the existing versioned `localStorage` record per event and stage, without a separate save file. If storage cannot be used, the app SHALL keep the working draft in memory per event and stage for the current page session and warn that changes may be lost on reload. Preview SHALL NOT be autosaved and SHALL default to off on reload.

#### Scenario: Reload a draft with preview enabled
- **WHEN** a user reloads after saving what-if pins with the projection preview enabled
- **THEN** the same stage’s pins are restored and preview is off

#### Scenario: Autosave is unavailable
- **WHEN** storage fails or is not writable and the user makes picks, leaves the stage and returns in the same page session
- **THEN** the stage retains its own in-memory pins and the app warns that changes may be lost on reload

### Requirement: View changes preserve draft picks
Switching cards or tabs, toggling preview, navigating between stages, and entering, scrubbing or leaving replay SHALL NOT prune saved what-if pins. Historical replay SHALL be read-only for the bracket: the user SHALL NOT edit what-if pins or real results or invoke Clear my picks or Undo there. A keyboard-accessible “Back to latest” action SHALL restore the current bracket and its normal editing controls.

#### Scenario: Visit an earlier round and return
- **WHEN** the user enters historical replay before a saved matchup exists and then selects “Back to latest”
- **THEN** historical replay did not allow bracket edits or prune the pin, and the latest view restores the current picks, real results and available editing controls

#### Scenario: Change the selected card or tab
- **WHEN** the user switches Pick’Em cards or tabs and returns to the bracket
- **THEN** the stage still has the same saved what-if pins, including those hidden by the current view

### Requirement: Clear and undo bracket picks
At the latest replay point, “Clear my picks” SHALL clear only the current event and stage’s what-if pins and SHALL offer Undo for that clear. Undo SHALL restore the cleared pins that are still valid without overwriting newer picks. Both actions SHALL update the draft through the same autosave or in-memory fallback and SHALL leave Pick’Em cards and all real results unchanged.

#### Scenario: Clear and undo a draft with real results
- **WHEN** the user selects “Clear my picks” and then Undo without making other changes
- **THEN** only that stage’s what-if pins are cleared and restored, and its Pick’Em cards, shipped and app-entered real results, and other stages’ drafts stay unchanged

### Requirement: Draft invalidation notice
When an upstream outcome or a committed model change invalidates pins, the notice SHALL report the number cleared and identify the affected rounds.

#### Scenario: A changed matchup invalidates picks
- **WHEN** an upstream outcome or committed model change invalidates two pins in different rounds
- **THEN** the notice reports two cleared picks and names both rounds, even if preview is off

### Requirement: Bracket progress guidance
The Bracket view SHALL explain why the next Swiss round is not populated, identifying the blocking round and its unresolved match count. For an unresolved playoff slot it SHALL identify the feeding match. The view SHALL offer a keyboard-accessible shortcut that jumps to the referenced round or match when activated.

#### Scenario: Find what blocks the next round
- **WHEN** the next round or slot is waiting on unresolved matches
- **THEN** the view explains what is missing without scrolling, and activating the jump shortcut moves focus to the referenced round or match

### Requirement: Bracket scroll and keyboard focus
Bracket updates SHALL NOT automatically scroll to newly available content. Rerenders SHALL preserve keyboard focus on the same logical control where possible, or move focus to a nearby meaningful target without scrolling when that control is no longer available.

#### Scenario: A winner selection unlocks the next round
- **WHEN** a keyboard user selects the last unresolved winner in a Swiss round
- **THEN** the next round appears without autoscroll, and focus stays on the winner control or moves to a nearby meaningful target if that control is no longer available

### Requirement: Versioned saved data
All saved data SHALL record the format version that wrote it. A newer build SHALL migrate older saved data forward to its own format on first load and SHALL NOT discard data it can migrate. Data written by a newer build than the one running SHALL be left untouched, with a notice suggesting the newer file.

#### Scenario: Opening an updated build
- **WHEN** a user who saved cards with an older build opens a newer build
- **THEN** their cards, results and adjustments appear, and the saved data now records the newer format version

#### Scenario: Opening an older build after a newer one
- **WHEN** a user opens an older build after a newer build has saved data
- **THEN** the older build does not overwrite the newer data and shows a notice that a newer version was used

### Requirement: Saved state migration
State saved by the previous single-stage version, including real results entered before the restructure, SHALL be carried over to the matching stage of the new event format. Manual adjustments saved for Stage 2 become event-wide values.

#### Scenario: Existing Stage 2 cards
- **WHEN** a user who saved Stage 2 cards before this change opens the new version
- **THEN** those cards appear on Singapore Stage 2

#### Scenario: Results entered before the restructure
- **WHEN** a user entered Stage 2 real results in the single-stage version
- **THEN** the same results appear as real results on Singapore Stage 2 after the upgrade
