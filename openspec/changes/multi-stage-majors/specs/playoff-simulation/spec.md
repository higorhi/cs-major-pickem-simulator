# Spec Delta

## Purpose

Simulates the 8-team single-elimination playoffs of a Major, shows the bracket, and reports each team’s chance of reaching each round and winning the title.

## ADDED Requirements

### Requirement: Playoff bracket structure
A playoff stage SHALL take 8 teams in seed order and play quarterfinals, semifinals and a grand final in a fixed bracket: seed 1 vs 8 and 4 vs 5 feed one semifinal, seed 2 vs 7 and 3 vs 6 the other.

#### Scenario: Quarterfinal pairings
- **WHEN** the Singapore playoffs are loaded with 8 seeded teams
- **THEN** the quarterfinals are 1v8, 4v5, 2v7 and 3v6, and the winners of 1v8 and 4v5 meet in a semifinal

### Requirement: Series length per round
Each playoff round SHALL use its declared series length; a best-of-N win chance SHALL be derived from the per-map chance.

#### Scenario: Bo5 grand final
- **WHEN** a team has a 60% per-map chance in the grand final
- **THEN** its simulated grand-final win chance equals the best-of-five chance for 60% (about 68%)

### Requirement: Round odds per team
Simulations SHALL report, per team, the chance of winning its quarterfinal, reaching the final and winning the title, at each of the five VRS weights and averaged, honouring real results.

#### Scenario: Title odds sum to one
- **WHEN** the playoffs are simulated
- **THEN** the title chances of the 8 teams sum to 100% at each VRS weight

#### Scenario: Quarterfinal already played
- **WHEN** a quarterfinal has a real result
- **THEN** the winner has a 100% chance of reaching the semifinal and the loser 0% for every later round

### Requirement: Playoff bracket view
The playoff Bracket view SHALL open with seeded quarterfinals and no hypothetical winners. With projections hidden, real results and what-if pins SHALL advance teams, with real results taking precedence. The view SHALL show win chances and enable picks only once both teams are known, and show a champion only once the final has a winner.

#### Scenario: Advance a single quarterfinal winner
- **WHEN** the user picks a quarterfinal winner with projections hidden
- **THEN** that winner appears in the appropriate semifinal slot
- **AND** the empty slot identifies the quarterfinal winner it is waiting for, and the semifinal remains unselectable until that winner is known

### Requirement: Optional playoff bracket projections
The playoff Bracket view SHALL provide the same off-by-default “Show projected results” checkbox as Swiss. The preview SHALL pick model favorites only for unresolved matches, distinguish speculative fixtures, and never create pins or real results. The Bracket view SHALL NOT offer sampled draws.

#### Scenario: Preview the remaining bracket
- **WHEN** the user enables projections with the playoff bracket incomplete
- **THEN** the preview shows a projected path to the champion, using the current model and respecting real results and pins without creating any new picks

### Requirement: Conditional playoff pins
In What-if mode, users SHALL be able to pin a winner in a projected matchup. The pin SHALL apply only to the same round and pair of teams and SHALL clear if a feeder result or committed model change replaces the matchup. Hiding projections SHALL NOT invalidate pins.

#### Scenario: An earlier pick changes a semifinal
- **WHEN** the user changes a quarterfinal winner that feeds a pinned semifinal matchup
- **THEN** the old semifinal pin is cleared if the opponent changed, without disturbing pins for unaffected matchups

#### Scenario: Commit a model change
- **WHEN** the user commits a model change that replaces a projected matchup with a pin
- **THEN** the pin is cleared and a notice reports how many picks were cleared because their matchups changed, even if projections are hidden
- **AND** pins for unchanged matchups survive probability changes, and intermediate slider values do not clear pins

### Requirement: Visual playoff winner markers
The playoff Bracket view SHALL use the same distinct icons and visual treatments for picks, projections, and real results as the Swiss view, with a compact legend, tooltips, and accessible names rather than repeated row labels.

#### Scenario: Pin the projected favorite
- **WHEN** the user clicks the projected winner in What-if mode
- **THEN** its marker changes from projection to user pick even though the winner has not changed

### Requirement: Real playoff results require known fixtures
Real-result entry SHALL be limited to fixtures established by seeding and preceding real results.

#### Scenario: Projected semifinal is not a real fixture
- **WHEN** a semifinal matchup is only established by hypothetical or projected quarterfinal winners
- **THEN** its result cannot be recorded as real

### Requirement: Playoff simulations page
The Simulations & Model page for a playoff stage SHALL show a round-odds table (quarterfinal win, final, title) instead of the Swiss finish table; Swiss-only widgets SHALL be hidden.

#### Scenario: Swiss widgets hidden
- **WHEN** the playoff stage is selected
- **THEN** the 3–0 / 0–3 insights and the Swiss finish table are not shown
