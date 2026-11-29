# Spec Delta

## Purpose

Open later Major stages from settled Swiss results offline, without making fixture availability depend on model ratings or losing saved work when qualification changes.

## ADDED Requirements

### Requirement: Qualification uses only complete settled real results
A result-derived stage SHALL unlock only when its source Swiss stage has a valid result for each of its 33 actual fixtures. Qualification SHALL use the latest settled merge of bundled and saved real results, with valid bundled results taking precedence over conflicting saved ones. It SHALL NOT use historical replay cutoffs, what-if pins, projections, or Monte Carlo outcomes.

#### Scenario: Hypothetical winners cannot complete qualification
- **WHEN** 32 source fixtures have settled real winners and the last has only a what-if winner or projection
- **THEN** the destination remains locked and explains which source stage still needs valid real results

#### Scenario: Raw entries do not establish completeness
- **WHEN** there are 33 raw entries but a duplicate, impossible pairing, or invalid winner leaves fewer than 33 distinct settled fixtures
- **THEN** the destination remains locked and only valid settled fixtures count toward progress

#### Scenario: Mixed sources and historical viewing
- **WHEN** bundled and saved real results together settle all 33 fixtures, including a pairing for which a bundled result overrides a conflicting saved winner
- **THEN** the downstream field uses the settled winners, the conflict is reported, and moving the source view to a historical point does not change qualification

### Requirement: Final Swiss order determines qualifier seeds
The eight advancing teams SHALL be ordered by final stage record (3–0, then 3–1, then 3–2), then descending final Buchholz, then better initial seed. Final Buchholz SHALL sum each played opponent's final wins minus final losses, including opponents who were eliminated.

#### Scenario: Records outrank tie-breaks
- **WHEN** a 3–1 qualifier has a higher Buchholz score than a 3–0 qualifier
- **THEN** the 3–0 qualifier ranks first of the two

#### Scenario: Final opponent records and seed break ties
- **WHEN** qualifiers have the same stage record and an opponent's final result changes their relative Buchholz scores
- **THEN** the order uses the final scores rather than the scores when they qualified, with the better initial seed first if their final scores tie

### Requirement: Singapore Stage 3 combines invites and qualifiers
When Singapore Stage 3 has no explicit seed list, it SHALL assign seeds 1–8 to the confirmed invites in the November 2 pre-event global VRS order and seeds 9–16 to the eight Stage 2 qualifiers in final Swiss order, without duplicate teams.

#### Scenario: Stage 2 settles
- **WHEN** Singapore Stage 2 settles all 33 valid real fixtures
- **THEN** Singapore Stage 3 opens with MOUZ, Vitality, FURIA, Aurora, Spirit, BetBoom, Falcons, and Legacy in seeds 1–8, followed by the eight Stage 2 qualifiers in order
- **AND** opening the stage does not record any winners for its fixtures

### Requirement: Singapore playoffs use the final Stage 3 order
When Singapore playoffs have no explicit seed list, they SHALL assign seeds 1–8 to the eight Stage 3 qualifiers in final Swiss order. The bracket SHALL place 1 vs 8 and 4 vs 5 in one half, and 2 vs 7 and 3 vs 6 in the other.

#### Scenario: Stage 3 settles
- **WHEN** Singapore Stage 3 settles all 33 valid real fixtures
- **THEN** the four quarterfinals and semifinal feeds follow the specified seeds and halves without recording winners for any fixture

### Requirement: Bundled seed lists are authoritative
A valid explicit bundled seed list SHALL take precedence over result-derived seeds. Unconfigured stages without a seed list SHALL remain unset rather than infer a field.

#### Scenario: Published field differs from derived order
- **WHEN** an explicit seed list is bundled for a destination and its source is incomplete or produces a different order
- **THEN** the bundled order is used and changes to the source results do not relock or reseed that destination

### Requirement: Fixtures and odds have independent readiness
A valid seeded field with a declared format SHALL support known fixtures, manual real-result entry and result-based tracking without model ratings. Odds and model-dependent features SHALL require valid, documented pre-stage VRS and HLTV snapshots covering the field. The app SHALL explain unavailable odds and SHALL NOT fetch or substitute guessed ratings at runtime.

#### Scenario: Fixtures are known but ratings are not available
- **WHEN** a stage has a valid seeded field and verified format but its snapshots are missing, incomplete, or not demonstrably pre-start
- **THEN** users can see known fixtures and enter real results offline
- **AND** the stage explains why odds, projections, and model-based card optimization are unavailable and neither stale nor fabricated probabilities are shown

#### Scenario: A later offline bundle includes verified snapshots
- **WHEN** a bundle supplies valid pre-stage snapshots for the resolved field
- **THEN** the stage makes model features available without changing how the fixtures are seeded

### Requirement: Corrected results preserve downstream work by identity
Changes to settled source results SHALL immediately recompute or relock result-derived descendants. Saved downstream cards, results, and drafts SHALL stay associated with their original team keys. Entries incompatible with the new field or fixtures SHALL be kept inactive with a visible explanation, not silently applied, reassigned or erased.

#### Scenario: Correction reorders a known field
- **WHEN** an upstream correction changes the seed order but leaves the destination field complete
- **THEN** team picks still refer to their original teams and saved results and pins apply only to their original valid round and matchup
- **AND** an inapplicable playoff pick is not moved to a different bracket path or scored as a different team

#### Scenario: Correction relocks or replaces teams
- **WHEN** an upstream correction removes a settled fixture or replaces a qualifier after downstream work has been saved
- **THEN** an affected stage relocks or shows the revised field as appropriate, with affected entries inactive and a notice describing why
- **AND** compatible saved entries can be restored if the matching field and fixtures return, including after reload
