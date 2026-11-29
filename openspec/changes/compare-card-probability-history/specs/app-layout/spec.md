# Spec Delta

## MODIFIED Requirements

### Requirement: My picks page
My picks SHALL hold the cards, the team pool (build mode only), Add card, the target and the collapsed ranking-dependence verdict with its chart. When the shared Chance over time chart is available, it SHALL appear below the cards and above the ranking-dependence section, if present. The chart SHALL be expanded by default and collapsible.

#### Scenario: Ranking verdict
- **WHEN** two complete cards exist
- **THEN** My picks shows a one-line verdict such as “Card A leads at every VRS weight”, and expanding it shows the chart

#### Scenario: Shared history on My picks
- **WHEN** the shared chart is first shown for a stage
- **THEN** it is expanded below the cards and above ranking dependence, where that section is available
- **AND** collapsing it hides the plot and readout without changing the cards or timeline
