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
The Scenario page for a playoff stage SHALL show the bracket with each match’s win chances, support favorites-win and sampled-draw modes, what-if pins and fixing real results, like the Swiss view.

#### Scenario: Sampled draw
- **WHEN** the user rolls a sampled draw on the playoff stage
- **THEN** a full bracket is played out with a champion, using the current head-to-head weight

### Requirement: Playoff simulations page
The Simulations & Model page for a playoff stage SHALL show a round-odds table (quarterfinal win, final, title) instead of the Swiss finish table; Swiss-only widgets SHALL be hidden.

#### Scenario: Swiss widgets hidden
- **WHEN** the playoff stage is selected
- **THEN** the 3–0 / 0–3 insights and the Swiss finish table are not shown
