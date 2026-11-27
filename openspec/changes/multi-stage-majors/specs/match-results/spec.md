# Spec Delta

## Purpose

Lets real match results be fixed in a stage so that every view and simulation treats them as settled facts, and lets a finished stage be replayed round by round.

## ADDED Requirements

### Requirement: Fixing a real result in the Scenario view
In the Scenario view the user SHALL be able to mark the winner of any currently paired match as a real result. This is distinct from a what-if pin: real results apply to every simulation of that stage, pins only to the single scenario shown.

#### Scenario: Fixing a round-1 result
- **WHEN** the user marks NAVI as the real winner of NAVI vs PARIVISION in round 1
- **THEN** the match is shown as a real result and every simulation of the stage treats NAVI as having won it

#### Scenario: Pin stays hypothetical
- **WHEN** the user pins a winner without marking it as real
- **THEN** only the Scenario bracket uses it; Monte Carlo odds and Pick’Em chances are unchanged

### Requirement: Real results are visually distinct
Matches with real results SHALL be shown differently from simulated matches and from what-if pins, in both the bracket and any per-match listing.

#### Scenario: Three kinds of matches
- **WHEN** a bracket contains a real result, a pinned match and a simulated match
- **THEN** each is visually distinguishable and the legend explains the difference

### Requirement: Correcting real results
The user SHALL be able to remove or change a real result. Results in later rounds that depend on a changed pairing SHALL be removed, with a notice saying how many were cleared.

#### Scenario: Changing a round-1 result
- **WHEN** the user changes a round-1 real result after round-2 results were entered
- **THEN** round-2 results whose pairings no longer exist are removed and the user is told how many

### Requirement: Real results persist per stage
Real results entered in the app SHALL be saved in the browser per event and stage and restored on reload. Results shipped in the event data SHALL also be loaded; app-entered results never overwrite shipped ones silently.

#### Scenario: Reload keeps results
- **WHEN** the user enters three real results and reloads the page
- **THEN** the same three results are shown and used

#### Scenario: Shipped results for a finished stage
- **WHEN** Stage 1 is loaded with its results included in the event data
- **THEN** all its matches show as real results without any user entry

### Requirement: Simulations use real results as constants
All simulations of a stage SHALL keep its real results fixed and simulate only the remaining matches: Monte Carlo finish odds, the VRS-weight sweep, Pick’Em odds and auto-fill, and the Scenario bracket.

#### Scenario: Team already eliminated
- **WHEN** a team has three real losses
- **THEN** every simulation reports it eliminated with probability 100% at its actual record

#### Scenario: Re-run after entering a result
- **WHEN** the user fixes a new real result
- **THEN** the simulations re-run automatically with the result included

### Requirement: Decided picks on cards
Pick’Em cards SHALL mark each pick as correct, wrong or still open based on real results, and show how many picks are already correct alongside the chance of reaching the target.

#### Scenario: Pick decided
- **WHEN** a team in a card’s 0–3 slot wins a real match
- **THEN** that pick is marked wrong and the card’s chance of reaching the target is computed with it counted as wrong

#### Scenario: Target already reached
- **WHEN** a card already has 5 correct picks from real results and the target is 5
- **THEN** its chance of reaching the target is shown as 100% and marked as reached

### Requirement: Round-by-round replay
For a stage with real results the user SHALL be able to choose a point in the stage (before round 1, after round 1, … after the last recorded round) and see the bracket, finish odds and card chances as they stood then, with later results hidden and simulated.

#### Scenario: Replay after round 2
- **WHEN** the user sets the replay point to “after round 2” on a finished stage
- **THEN** only round 1 and 2 real results are fixed and rounds 3–5 are simulated

#### Scenario: Leaving replay
- **WHEN** the user returns the replay point to “latest”
- **THEN** all real results are fixed again
