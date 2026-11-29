# Spec Delta

## ADDED Requirements

### Requirement: Tracking tickets update in place
For the same stage and card layout, a viewing-point or comparison change SHALL preserve the existing ticket and pick elements, keyboard focus, and scroll position. Forecasts, counts, status, and trend selection SHALL update independently. Unchanged fields SHALL remain still. Reduced-motion users SHALL receive immediate updates with the same information.

#### Scenario: Step forward a Swiss round
- **WHEN** the user selects After R2 while tracking the same cards
- **THEN** the existing tickets and tiles stay in place, and only changed values, statuses, and trend selection update
- **AND** a changed headline can count to the new value without replaying a card entrance animation
- **AND** existing stats move smoothly when the header reflows, newly visible widgets fade in, and absent widgets do not reserve unnecessary space

#### Scenario: Forecast is not ready
- **WHEN** recorded results for the destination are available but its forecast or the baseline forecast is pending
- **THEN** pick statuses update immediately and any retained forecast from another point is identified as stale or updating
- **AND** no comparison delta is displayed until the correct two forecasts are available

#### Scenario: Navigate rapidly
- **WHEN** the user selects another point before a forecast or animation completes
- **THEN** a superseded result or animation cannot overwrite the new destination's display

### Requirement: Headline chance comparison
For a complete card, My picks SHALL compare the same headline metric under the same odds settings at both endpoints. An explicit range takes precedence; a single selected period compares with its preceding reached point, regardless of navigation history. The view SHALL label both endpoints and show the delta in percentage points. Neither Live nor Picks lock alone has a baseline or delta.

#### Scenario: Jump to round 4
- **WHEN** the user clicks After R4 from Picks lock with no explicit comparison
- **THEN** the delta compares After R3 with After R4, not Picks lock with After R4

#### Scenario: Live shows overall card progress
- **WHEN** no period is selected and the live view includes real results
- **THEN** cards show current odds and results without a comparison delta or period-specific highlights

#### Scenario: Compare a longer interval
- **WHEN** the user compares Picks lock and After R4 and the card chance is 42% and 31%, respectively
- **THEN** the ticket shows the destination chance and a −11 percentage-point change from Picks lock

### Requirement: First deciding round on pick tiles
A decided Swiss or playoff pick SHALL show a hit or miss marker and the first round when real results made its status final. The marker SHALL have an accessible explanation. Markers SHALL reflect only the results visible at the destination. Picks decided after the baseline and through the destination SHALL stay visually highlighted while that comparison is shown. Earlier decisions retain their markers without the comparison highlight.

#### Scenario: Rewind a Swiss miss
- **WHEN** a 3–0 pick loses for the first time in round 2 and the user views After R2
- **THEN** the tile shows a miss attributed to round 2
- **AND** returning to After R1 makes the tile open again without revealing the later loss

#### Scenario: Playoff champion eliminated early
- **WHEN** a team's quarterfinal loss makes a champion pick impossible
- **THEN** that pick is marked as a miss decided in the quarterfinals, not in the final

#### Scenario: A decision predates the selected range
- **WHEN** a pick was decided in R1 and the user compares After R2 through After R4
- **THEN** its R1 marker remains and the tile is not emphasized as a new decision
