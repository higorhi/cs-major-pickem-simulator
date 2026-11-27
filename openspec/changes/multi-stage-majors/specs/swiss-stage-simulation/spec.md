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
Real results can only be fixed in the app on matches the bracket shows. A result in the event data for two teams the pairing rules would not pair SHALL be ignored with a visible warning naming the match and the expected pairing.

#### Scenario: In-app entry only on shown matches
- **WHEN** the user is in the Scenario view
- **THEN** the real-result action is offered only on matches currently in the bracket

#### Scenario: Data result on an unpaired match
- **WHEN** a result is supplied in the event data for two teams the pairing rules would not pair in that round
- **THEN** the stage loads with a visible warning naming the match and the expected pairing, and that result is ignored
