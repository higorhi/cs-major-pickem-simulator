# Proposal

## Why

The Upsets control describes an abstract rating gap rather than showing what happens to two recognizable teams. The ratings table also presents stage-relative positions as ranks and hides team information when the model cannot produce odds.

## What Changes

- Replace the abstract Upsets example with a live illustrative Bo1 between the selected stage’s two highest raw-VRS teams. Keep that pair fixed as settings change; show both current probabilities and a compact curve with every slider step, the current setting and Valve’s default scale. Keep pair selection in the existing Head-to-head tool rather than duplicating it in this preview.
- Add Teams as the fifth tab and display rankings in a responsive logo grid. Show both published global ranks and both point totals, with the exact edition dates and sources. Sort by either ranking system; show a dash for rank values that cannot be verified.
- Use the same event-wide rankings in both scopes: the Major invite VRS snapshot and the HLTV edition closest to that snapshot. Default to the resolved selected-stage field and offer All Major teams; the filter changes which teams are listed, not their ranks. Keep team browsing available before qualification is settled or model odds are available.
- Hover or focus a team tile to preview its lineup; expand it to show sourced, bundled Major registrations, including confirmed stand-ins, and a separate read-only **Model strength** section for the selected stage when available. Keep editable Elo adjustments and existing simulation settings in Model Lab.
- Support phone layouts, keyboard interaction, English and Brazilian Portuguese, and the standalone offline build. Keep rating points, seeding, probability calculations, persistence, share formats and completed Pick’Em hypothesis work unchanged. Clear the bundled Singapore Elo tweaks; leave saved adjustments intact.

## Capabilities

### New Capabilities

- `major-team-directory`: Browse verified published ranking editions and registered Major lineups separately from model readiness and seeding.
- `matchup-sensitivity-preview`: Inspect the live effect of the Upsets setting on a fixed, illustrative Bo1 from the stage field.

### Modified Capabilities

- `app-layout`: Add the Teams page and route, relocate ratings, and keep model controls in Model Lab.

## Impact

- `index.html`, `css/styles.css`, `js/app/core.js`, and `js/app/lab.js` for the tab, routing and preview; a dedicated Teams view for sorting and disclosures.
- `events/singapore-2026.js` needs edition-specific published ranks, a full-field baseline, and Major registration evidence. `js/events.js` will expose this metadata independently of existing odds readiness.
- Both locale dictionaries, `README.md`, and event, model and browser regression coverage. Existing `scripts/bundle.mjs` can embed the new source data and UI without a runtime dependency.
