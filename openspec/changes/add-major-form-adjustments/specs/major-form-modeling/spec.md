# Major form modeling

## Purpose

Explain recent Major performance relative to opponent strength and let users compare its effect on the stage forecast.

## ADDED Requirements

### Requirement: Optional prior-stage form

Model lab SHALL offer a stage-scoped, default-off Major form setting for Stage 3 when Stage 2 has complete verified results and eligible ratings. It SHALL derive an opponent-adjusted, regularized Elo contribution from those series and use it in forecasts only when enabled.

#### Scenario: Compare rankings-only and adjusted forecasts

- **WHEN** a user enables form for an eligible stage
- **THEN** the app fills eligible stage inputs with suggested form Elo where no manual stage override exists and recomputes forecasts

#### Scenario: Replace a form suggestion

- **WHEN** a user changes a suggested +39 to +30 in the stage input
- **THEN** the effective adjustment is +30, and clearing the manual entry restores +39 while form remains enabled

#### Scenario: Evidence is incomplete

- **WHEN** the previous stage's verified results or baseline ratings are incomplete
- **THEN** the app explains why form is unavailable and keeps the existing forecast and manual adjustment controls available whenever their rating prerequisites are met

### Requirement: Explain each qualifier's path

Model lab SHALL show each qualifier's record, expected wins against its actual opponents, the baseline win probability and result of each series, and the suggested Elo. Baseline probabilities SHALL use pre-source-stage rankings and each fixture's series format.

#### Scenario: Two teams finish unbeaten

- **WHEN** two qualifiers share a 3–0 record but faced different opponents
- **THEN** their match breakdowns and suggested adjustments reflect the different win probabilities

### Requirement: Explain manual Elo in matchup terms

Model lab SHALL explain Elo in plain language and show baseline and adjusted series win probabilities for the selected matchup. The comparison SHALL identify the format and show the percentage-point change.

#### Scenario: Add 150 Elo in an even matchup

- **WHEN** a user gives one of two otherwise evenly rated teams a +150 Elo adjustment in a Bo1
- **THEN** the comparison shows its chance moving from 50% to approximately 70% and identifies the roughly 20 percentage-point increase

#### Scenario: Change the format

- **WHEN** the user selects a Bo3 for the same matchup
- **THEN** the calculator uses the simulator's Bo3 conversion and shows an adjusted chance of approximately 79%

### Requirement: Restore official recorded results

For supported stages, the app SHALL seed official results on first use. Existing saves, including deliberate clears, SHALL take precedence. Users SHALL be able to edit, clear, or restore the selected stage's recorded results. A manual restore that would overwrite saved matches SHALL require explicit replacement.

#### Scenario: Open a closed stage for the first time

- **WHEN** a browser first uses Singapore Stage 1 or Stage 2 without prior recorded-results state for that stage
- **THEN** the stage starts with its official results as editable recorded matches

#### Scenario: Reopen an intentionally cleared stage

- **WHEN** a user clears all results for either stage and reloads the app
- **THEN** the stage stays empty until they record matches or explicitly load the official results

#### Scenario: Clear or edit loaded results

- **WHEN** a user loads official Stage 2 results, then clears them or records a different winner for a valid fixture
- **THEN** the existing resolver uses the user-recorded matches for that stage, applies the existing pairing and fixture validation, and preserves the user's choices across reloads
- **AND** the official preset remains available to restore, and Major form continues to use verified match history

### Requirement: Suggest an Upsets setting from earlier stages

Model lab SHALL offer a regularized Upsets suggestion based on verified earlier matches, their pre-stage rankings, and series formats. It SHALL disclose the evidence used and apply the suggested setting only on user action.

#### Scenario: Fit Stage 3 from both earlier stages

- **WHEN** Stage 1 and Stage 2 have eligible evidence and the user requests a fit for Stage 3
- **THEN** the app uses both stages and shows the suggestion and match count while leaving the current slider value in place

#### Scenario: Fit Stage 2 with Manual HLTV scaling

- **WHEN** the user requests a Stage 2 fit in Manual HLTV mode and Stage 1 has eligible evidence
- **THEN** the app fits from Stage 1 and leaves the HLTV scale unchanged when the suggestion is applied

#### Scenario: No usable earlier evidence

- **WHEN** a stage has no eligible earlier results or the selected settings make the slider insensitive
- **THEN** the app explains why a suggestion is unavailable and the manual slider remains available wherever the stage model is available

### Requirement: Review adjustments together

Model lab SHALL place the Major form toggle and per-team evidence in Team adjustments. Each eligible team row SHALL show its suggested Elo and any applied form contribution. Upsets and form SHALL remain independently adjustable and use a shared matchup preview.

#### Scenario: Compare the contribution of each adjustment

- **WHEN** a user adjusts Upsets, enables form, or adds manual Elo
- **THEN** the preview identifies each applied effect for the same matchup and format
- **AND** changing one control leaves the other control's selection intact
