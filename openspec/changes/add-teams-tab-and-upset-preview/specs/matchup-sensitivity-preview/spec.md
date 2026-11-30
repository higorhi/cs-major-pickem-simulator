# Spec Delta

## Purpose

Makes the Upsets setting understandable through a live, illustrative Bo1 matchup and a view of how its probabilities change across the entire slider.

## ADDED Requirements

### Requirement: Fixed illustrative Bo1 pair
Model Lab SHALL default the preview to the two highest raw VRS point totals in the resolved selected stage, breaking ties by existing seed order. Team identity and order SHALL remain fixed while the same eligible field and VRS snapshot are active. The preview SHALL be labeled as an illustrative Bo1, not a scheduled fixture or bracket prediction. Custom pair selection remains in Head-to-head.

#### Scenario: Settings shift the favorite
- **WHEN** the user changes the Upsets slider or other model settings so the second team becomes more likely to win
- **THEN** the same teams remain in the same order and their displayed win chances reflect the reversal

#### Scenario: Change the selected field
- **WHEN** the user switches stages or real results resolve a different eligible field for the selected stage
- **THEN** the preview uses the top two raw VRS teams of that field, not participants from the previous field

### Requirement: Live Bo1 model probabilities
The preview SHALL show complementary current Bo1 win chances for both teams on slider input, whether by drag or keyboard, using the existing matchup model, the full stage field, current ranking weight, HLTV scale settings and effective Elo adjustments. The preview SHALL NOT launch additional bracket simulations.

#### Scenario: Compare with Head-to-head
- **WHEN** the same teams and settings are shown in Head-to-head and the Upsets preview
- **THEN** the preview agrees with the blended Bo1 odds, including effective stage overrides

#### Scenario: No usable model
- **WHEN** the selected stage has no usable model or fewer than two eligible teams
- **THEN** no stale, neutral or invented preview odds are shown and the existing unavailable state is used

### Requirement: Complete slider curve with two references
The preview SHALL plot both teams’ Bo1 probabilities at every allowed slider step, varying only the Upsets scale. It SHALL mark the current scale and Valve’s default scale of 400 using distinguishable non-color cues and text, with a readable alternative to the visual chart. The Valve reference changes only the scale, not the rest of the model settings.

#### Scenario: Read a close matchup
- **WHEN** both teams are close to even across the slider
- **THEN** the chart labels its zoomed probability range and 50% line, keeps that range fixed while the slider moves, and shows each team’s percentage-point change from Valve’s default

#### Scenario: Current marker coincides with Valve’s
- **WHEN** the slider is at 400
- **THEN** both reference labels remain identifiable and the shown probabilities agree

#### Scenario: Advanced scale is off the slider grid
- **WHEN** an advanced or saved scale falls between steps or outside the slider range
- **THEN** the readout uses the exact effective scale and probabilities; the current marker uses the exact in-range value or explicitly indicates that it is off-scale, without changing the setting or dropping slider steps

#### Scenario: Phone and keyboard use
- **WHEN** the preview is used by keyboard, on a phone or in the standalone build without a network
- **THEN** current probabilities and reference values are readable without hover or page-wide horizontal scrolling, using the active English or Brazilian Portuguese locale
