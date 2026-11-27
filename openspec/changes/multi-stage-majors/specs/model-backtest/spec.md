# Spec Delta

## Purpose

Shows, for a finished stage, how well each VRS/HLTV weight predicted what actually happened, using only ratings available before the stage, so the user can judge which ranking to trust.

## ADDED Requirements

### Requirement: Pre-stage ratings only
The model check SHALL use the stage’s pre-stage rating snapshot (dates shown) and SHALL NOT be offered for a stage whose snapshot is dated after the stage started.

#### Scenario: Snapshot taken after the stage began
- **WHEN** a finished stage’s VRS snapshot is dated after its first match
- **THEN** the model check is unavailable and explains that the ratings already include the results

### Requirement: Match-level scores per weight
For a finished stage the model check SHALL score every real match at each VRS weight (0, 25, 50, 75, 100%) by the probability the model gave the actual winner (as a series, honouring Bo1/Bo3), reporting average log loss, Brier score and the share of matches where the favourite won.

#### Scenario: Scores table
- **WHEN** the user opens the model check for Stage 1
- **THEN** a table shows log loss, Brier score and favourite-win rate for each of the five weights, with the best value per metric highlighted

### Requirement: Outcome-level comparison
The model check SHALL compare each weight’s pre-stage finish odds with the actual finishes, including the probability each weight gave every team’s actual record.

#### Scenario: Surprise finishes
- **WHEN** a team finished 3–0 that every weight gave under 10%
- **THEN** the team is listed among the biggest surprises with each weight’s probability

### Requirement: Card hindsight
For a finished stage the model check SHALL show how each card currently saved for that stage would have scored and what chance each weight had given it before the stage. Cards are not locked, so this reflects the cards as they are now.

#### Scenario: Card result
- **WHEN** Card A scored 6/10 in Stage 1
- **THEN** it shows 6/10 next to the pre-stage chance of 5+ at each weight

### Requirement: Small-sample warning
The model check SHALL state the number of matches scored and warn that one stage is too few matches to conclude which ranking is better.

#### Scenario: Warning shown
- **WHEN** the model check displays results for a single stage of 33 matches
- **THEN** a visible note states the sample size and that the differences may be noise
