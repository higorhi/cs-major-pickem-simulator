# Spec Delta

## ADDED Requirements

### Requirement: Pick consensus counts complete cards
Pick consensus SHALL count each complete card currently shown for the selected event and stage once, including imported cards. Incomplete cards SHALL contribute neither picks nor denominator. The digest SHALL state how many complete cards were counted and distinguish their pick shares from people counts and outcome odds.

#### Scenario: A mixed set of cards
- **WHEN** four complete Stage 1 cards and one incomplete Stage 1 card are shown, and three complete cards plus the incomplete card put NAVI in 3–0
- **THEN** NAVI is shown as 3 of 4 cards (75%) in 3–0, and cards from other stages do not contribute

#### Scenario: No complete cards
- **WHEN** there are no complete cards in Swiss or playoff ticket view
- **THEN** the digest explains that a complete card is needed and shows no rankings or percentages

### Requirement: Swiss consensus is ranked by exact bucket
The digest SHALL provide keyboard- and touch-operable controls for 3–0, Advance (3–1 or 3–2), and 0–3. It SHALL show every team with at least one pick in the selected bucket, ranked by descending count with alphabetical ties, with each row showing the count out of all complete cards and the percentage. Labels and numbers SHALL follow the active language.

#### Scenario: A team appears in two buckets
- **WHEN** one of two complete cards picks NAVI 3–0 and the other picks NAVI in Advance
- **THEN** NAVI shows 1 of 2 (50%) in each of those two lists and does not appear in 0–3

#### Scenario: Change buckets without editing
- **WHEN** the user selects 0–3 using the keyboard or touch
- **THEN** the selected bucket is identifiable, the 0–3 ranking is shown, and neither the cards nor the viewing point change

### Requirement: Playoff consensus ranks champion and finalist picks
The playoff digest SHALL offer keyboard- and touch-operable Champion and To reach the final controls. Each complete card SHALL contribute one champion and both projected finalists, including its champion. Each category SHALL list every picked team by descending count with alphabetical ties, showing the count out of all complete playoff cards and the percentage. Labels and numbers SHALL follow the active language.

#### Scenario: The same finalists but different winners
- **WHEN** two complete cards pick NAVI and Vitality to reach the final, one chooses NAVI to win, the other chooses Vitality, and an incomplete card also includes NAVI
- **THEN** both teams show 2 of 2 (100%) under To reach the final and 1 of 2 (50%) under Champion

### Requirement: Swiss consensus highlights split placements
When at least two exact Swiss buckets have picks for a team, the digest SHALL highlight one Split pick and display its positive bucket counts. It SHALL rank eligible teams by the second-highest bucket count, then by total cards picking the team, then alphabetically. Cards omitting a team SHALL NOT count as a bucket. The callout SHALL be hidden when no split exists or in playoffs.

#### Scenario: Find the strongest split
- **WHEN** NAVI is picked 3–0 by two cards and to Advance by two cards, and Vitality is picked 3–0 by three and to Advance by one
- **THEN** the callout highlights NAVI and shows the two picks in each bucket

#### Scenario: Omission is not a split
- **WHEN** cards omit teams or agree on a single bucket for each picked team
- **THEN** the callout is absent

### Requirement: Ranked teams reveal matching card names
Each Swiss and playoff ranking row SHALL let users expand or collapse a list of the current names of the complete cards that picked that team in the selected category. Collapsed rows SHALL show card tags in matching card colors; expanded rows SHALL show full names with matching swatches. The control SHALL work with keyboard and touch and SHALL NOT modify picks or change the viewing point.

#### Scenario: Inspect an exact Swiss bucket
- **WHEN** Alex picks NAVI 3–0, Davi picks NAVI in Advance, and the user expands NAVI in the 3–0 ranking
- **THEN** Alex is listed with the same color shown on Alex’s card and Davi is not listed

#### Scenario: Inspect and rename a playoff card
- **WHEN** a complete card contributes to an expanded To reach the final row and the user renames that card
- **THEN** the details use its new name and the count does not change

### Requirement: Pick consensus follows current cards, not outcomes
The digest SHALL reflect changes to the current stage’s card set or bucket placements when shown. Its counts SHALL NOT depend on the viewing point, actual results, simulator settings, what-if predictions, or availability of odds.

#### Scenario: Import or edit cards
- **WHEN** cards are added or replaced via import, or picks change before returning from the builder
- **THEN** the visible digest reflects the new placements and complete-card count without a reload

#### Scenario: Replay or view without ratings
- **WHEN** the user moves between reached timeline points without changing cards, or opens a resolved Swiss or playoff stage without available odds
- **THEN** the digest uses current complete cards, not historical card edits or simulated runs
