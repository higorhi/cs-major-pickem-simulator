# Spec Delta

## Purpose

Simulates any 16-team Valve Major Swiss stage (Stage 1, 2 or 3) under the official pairing rules, the stage’s series-format rule and any real results, producing finish odds per team.

## ADDED Requirements

### Requirement: Official Swiss pairing
Each Swiss stage SHALL follow the Valve Major rules: 3 wins advance, 3 losses eliminate; round 1 pairs seed i against seed i+8; later rounds group teams by record, order them by Buchholz then initial seed, pair rounds 2–3 high against low and rounds 4–5 by the priority table, avoiding rematches.

#### Scenario: Any Swiss stage
- **WHEN** Stage 1, Stage 2 or Stage 3 is simulated
- **THEN** every bracket has 8, 8, 8, 6 and 3 matches per round, no rematches, and finish counts of 2/3/3/3/3/2 for 3–0 through 0–3

### Requirement: Series format per stage
Match length SHALL follow the stage’s declared rule: Bo3 for advancement and elimination matches with Bo1 otherwise, or Bo3 for every match. A Bo3 win chance SHALL be derived from the per-map chance.

#### Scenario: Stage 3 declared all Bo3
- **WHEN** Stage 3 declares every match Bo3
- **THEN** round-1 matches between 0–0 teams are simulated as Bo3

#### Scenario: Default rule
- **WHEN** Stage 1 declares Bo3 only for advancement and elimination
- **THEN** a 1–1 vs 1–1 match is Bo1 and a 2–2 vs 2–2 match is Bo3

### Requirement: Simulations across VRS weights
Every Monte Carlo run SHALL simulate the stage at VRS weights 0, 25, 50, 75 and 100% on identical random numbers, using the stage’s own rating snapshot, the shared upsets level and the manual adjustments in effect for that stage (event-wide values plus any stage overrides).

#### Scenario: Switching stage re-runs
- **WHEN** the user switches from Stage 2 to Stage 1
- **THEN** Stage 1 is simulated with Stage 1 ratings and results, and Stage 2 results are not reused

### Requirement: Real results honoured
Simulations SHALL keep every real result fixed. Rounds whose matches are all decided SHALL use the real pairings; only undecided matches and later rounds are drawn.

#### Scenario: Live stage after two rounds
- **WHEN** rounds 1 and 2 are fully recorded
- **THEN** every simulated bracket shares those 16 results and differs only from round 3 onwards

### Requirement: Pairing consistency check
Real results can only be fixed in the app on matches established by real results and initial seeding, not on hypothetical or projected matchups. A result in the event data for two teams the pairing rules would not pair SHALL be ignored with a visible warning naming the match and the expected pairing.

#### Scenario: In-app entry only on shown matches
- **WHEN** the user is in the Scenario view
- **THEN** the real-result action is offered only on matches established by seeding and preceding real results

#### Scenario: Data result on an unpaired match
- **WHEN** a result is supplied in the event data for two teams the pairing rules would not pair in that round
- **THEN** the stage loads with a visible warning naming the match and the expected pairing, and that result is ignored

### Requirement: Manual Swiss bracket progression
The Bracket view SHALL default to showing no hypothetical winners. Real results and explicit what-if pins SHALL advance the bracket, with real results taking precedence. With projections hidden, the next round SHALL remain unpopulated until every match in the preceding round has a real or explicitly pinned winner.

#### Scenario: Start from scratch
- **WHEN** the user opens a Swiss stage with no real results or pins
- **THEN** round 1 shows the seeded matchups without selected winners, and later rounds have no matchups

#### Scenario: Complete a round manually
- **WHEN** the user pins the last unresolved winner in a round with projections hidden
- **THEN** the next round appears using the Swiss pairing rules, without automatically selecting any winners

#### Scenario: Explain a blocked round
- **WHEN** projections are hidden and three matches remain unresolved in round 1
- **THEN** the view explains that three more winners are needed to reveal round 2 and updates the count as results are decided

### Requirement: Optional Swiss bracket projections
The Bracket view SHALL provide an off-by-default “Show projected results” checkbox. The preview SHALL pick model favorites only for unresolved matches, distinguish speculative fixtures, and never create pins or real results. The Bracket view SHALL NOT offer sampled draws.

#### Scenario: Preview updates as picks change
- **WHEN** a user pins an underdog in round 1 with projections enabled
- **THEN** the preview uses that winner and updates later matchups without pinning any predicted winners

### Requirement: Conditional Swiss pins
In What-if mode, users SHALL be able to pin a winner in a projected matchup. The pin SHALL apply only to the same round and pair of teams and SHALL clear if an upstream result or committed model change replaces the matchup. Hiding projections SHALL NOT invalidate pins.

#### Scenario: Hide a conditional pick without deleting it
- **GIVEN** a user pins FaZe to beat NAVI in a projected round 2 matchup
- **WHEN** the user hides projections before completing round 1
- **THEN** the round 2 preview disappears but the pin is retained
- **AND** if round 1 is completed with FaZe still paired against NAVI in round 2, the pin is shown again

#### Scenario: An upstream pick changes the opponent
- **GIVEN** a user pins FaZe to beat NAVI in round 2
- **WHEN** a change to round 1 instead pairs FaZe with Vitality
- **THEN** the FaZe–NAVI pin is cleared and FaZe–Vitality has no explicit winner, even if the preview predicts one

#### Scenario: Commit a model change
- **WHEN** the user commits a model change that replaces a projected matchup with a pin
- **THEN** the pin is cleared and a notice reports how many picks were cleared because their matchups changed, even if projections are hidden
- **AND** pins for unchanged matchups survive probability changes, and intermediate slider values do not clear pins

### Requirement: Visual Swiss winner markers
The Bracket view SHALL distinguish user picks, model projections, and real results with distinct icons and visual treatments that do not rely on color alone. A compact legend, tooltips, and accessible names SHALL explain the markers without repeated row labels.

#### Scenario: Pin the projected favorite
- **WHEN** the user clicks the projected winner in What-if mode
- **THEN** its marker changes from projection to user pick even though the winner has not changed
