# Spec Delta

## Purpose

Lets the user build Pick’Em cards for each stage of a Major, matching Valve’s Pick’Em challenges, and see each card’s chances against the simulations and real results.

## ADDED Requirements

### Requirement: Cards belong to a stage
Each stage SHALL have its own set of up to four cards. Swiss stages use Swiss cards; the playoff stage uses playoff cards.

#### Scenario: Different card types
- **WHEN** the user switches from Stage 3 to Playoffs
- **THEN** the Pick’Em panel shows playoff bracket cards instead of 3–0 / advance / 0–3 cards

### Requirement: Swiss card rules
A Swiss card SHALL have 2 picks for 3–0, 6 for advance (3–1 or 3–2) and 2 for 0–3, with distinct teams from that stage. A pick is correct only if the team finishes exactly in its slot’s records. The default target is 5 correct.

#### Scenario: Advance pick that goes 3–0
- **WHEN** a team in the advance slot finishes 3–0
- **THEN** that pick counts as wrong

### Requirement: Playoff card rules
A playoff card SHALL have 7 picks matching the in-game playoff Pick’Em: a winner for each quarterfinal, each semifinal and the grand final. Assumed (to be verified against the game before building): semifinal picks come from that side’s quarterfinal picks and the champion from the semifinal picks.

#### Scenario: Changing a quarterfinal pick
- **WHEN** the user changes a quarterfinal pick whose team was also picked in the semifinal or final
- **THEN** the dependent later picks are cleared

### Requirement: Playoff card goals
A playoff card SHALL be scored against Valve’s three playoff challenges: at least 2 correct quarterfinal picks, at least 1 correct semifinal pick, and the correct champion. The card SHALL show the chance of each goal and of all three together.

#### Scenario: Card stats
- **WHEN** a complete playoff card is evaluated
- **THEN** it shows four chances: 2+ quarterfinals, 1+ semifinal, champion, and all three, each from the same simulated brackets

### Requirement: Card stats across VRS weights
For every card type, the cards-across-weights chart SHALL show each card’s main chance at each VRS weight and the average, with a paired, noise-aware leader per weight. For playoff cards the main chance is all three goals together.

#### Scenario: Comparing two playoff cards
- **WHEN** two complete playoff cards exist
- **THEN** the chart shows both cards’ chance of meeting all three goals at 0, 25, 50, 75 and 100% VRS

### Requirement: Auto-fill per card type
The Maximize action SHALL work for both card types. For Swiss cards, goals are the target number of correct picks or the average number of correct picks. For playoff cards, goals are all three challenges, the champion pick, or the average number of correct picks.

#### Scenario: Maximize the champion pick
- **WHEN** the user maximizes a playoff card for the champion goal
- **THEN** the champion pick is the team with the highest title chance under the current odds view, and the rest of the bracket is consistent with it

### Requirement: Real results on cards
Cards SHALL account for real results: decided picks are marked correct or wrong and chances are conditioned on them (see match-results).

#### Scenario: Playoff champion pick eliminated
- **WHEN** the team picked as champion loses a real quarterfinal
- **THEN** the champion goal’s chance is 0% and the pick is marked wrong
