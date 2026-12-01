# Proposal

## Why

A team's path through the Major can contain information that broad ranking snapshots smooth over. Model lab can let players compare the published-rankings forecast with a tournament form scenario and understand what an Elo edit does to a matchup.

## What Changes

- Add an opt-in Major form adjustment for Stage 3, based on the previous Swiss stage's verified series results and strength of opposition.
- Add an optional Upsets suggestion based on verified results from all eligible earlier stages. Stage 2 can use Stage 1, and Stage 3 can use Stages 1 and 2.
- Separate ranking confidence from simulation run settings. Keep Major form in Team adjustments and show both effects in Head-to-head.
- Show each qualifier's record, expected wins against its opponents, match breakdown, and suggested Elo.
- Bundle verified results for Singapore Stages 1 and 2. On first use of each stage, seed the existing recorded-results workflow with its official preset. Let users clear, edit, or restore those results.
- Add a plain-language Elo guide and a live matchup comparison showing probabilities before and after adjustments.
- Capture a subtle 3–0 team-tile indicator as a follow-up proposal.

## Capabilities

### New Capabilities

- `major-form-modeling` — optional opponent-adjusted tournament form and Elo interpretation in Model lab.

### Modified Capabilities

None.

## Impact

Model lab, canonical Swiss results, the stage model, simulation caches, and bilingual copy. Singapore Stage 2 needs a verified match history before Stage 3 form can be enabled. The initial baseline, seed order, and existing manual adjustments retain their current behavior with form off.
