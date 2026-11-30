# Spec Delta

## MODIFIED Requirements

### Requirement: Four pages per stage
Each stage SHALL have five pages: My picks (default), Bracket, Odds, Model lab and Teams. Teams SHALL remain reachable when the stage field or model odds are unavailable.

#### Scenario: Default page
- **WHEN** the user opens a stage without a page in the URL
- **THEN** My picks is shown

#### Scenario: Teams before odds are available
- **WHEN** the user selects Teams while the selected stage field has not settled or its ratings cannot drive the model
- **THEN** the Teams panel is visible without requiring access to Model lab or the Odds page

### Requirement: Model lab page
Model lab SHALL hold the Upsets level and live Bo1 preview, ranking trust (“Odds from”), bracket count and seed, team adjustments, head-to-head (slider, matchup check, matrix), raw scales and the ranking-bias explainer. The published rankings grid SHALL be on Teams, not in Model lab.

#### Scenario: Settings in one place
- **WHEN** the user wants to change the Upsets level
- **THEN** it is on the Model lab page, reachable from the header’s Model shortcut

#### Scenario: Ranking chip
- **WHEN** the user clicks the header’s ranking chip
- **THEN** a small menu changes the “Odds from” view used by every page’s forecasts, not the published ranks on Teams

### Requirement: URLs and old links
The URL SHALL encode event, stage and page (`picks`, `bracket`, `odds`, `model`, `teams`). Old page names SHALL map to the new ones: `scenario` → `bracket`, `lab` → `model`.

#### Scenario: Old link
- **WHEN** the user opens `#singapore-2026/stage-1/lab`
- **THEN** Stage 1 opens on Model lab and the URL is rewritten to `#singapore-2026/stage-1/model`

#### Scenario: Teams link
- **WHEN** the user opens `#singapore-2026/stage-3/teams` or switches stages while on Teams
- **THEN** the Teams tab is selected and the URL identifies Teams for the active stage even if qualification is pending

## ADDED Requirements

### Requirement: Responsive keyboard page tabs
The page tabs SHALL keep all five labels and focus indicators visible and usable on phones and by keyboard. The active tab SHALL be linked to its panel and announced as selected.

#### Scenario: Keyboard navigation
- **WHEN** a user moves across the page tabs with the keyboard and activates Teams
- **THEN** focus is visible, Teams is announced as selected, and the same selected stage and timeline point are retained
