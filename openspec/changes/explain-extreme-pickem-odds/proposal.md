# Proposal

## Why

Pick’Em odds tell users what the model expects, but not which remaining results could meet or miss their target. Give the ticket a quick explanation and make Bracket the place to follow the full hypothesis round by round, without treating a forecast as a certainty.

## What Changes

- Offer the ticket action for complete, unresolved Swiss cards with unrounded odds above 80% or below 20% and a proved one- or two-match clinch or bust. On desktop, reveal it with a short slide on card hover or keyboard focus.
- Show separate Hit and Miss panels at the ticket’s viewing point (the destination in a comparison). Put a proved condition on its outcome’s side and link to an example on Bracket for the other side when found; distinguish proofs, examples and incomplete searches.
- Add a Swiss Bracket card selector that emphasizes the selected card’s picks and current what-if score without hiding fixtures. **Explore outcomes** opens the hypothesis view directly for a complete, unresolved card at any odds. Lead with proved clinch or bust conditions, show all other proved one- or two-match alternatives, and offer **Example hit** and **Example miss** when found. List the exact results shared by all paths to each outcome only when coverage is exhaustive.
- Use the same hypothesis in both tabs: a compact ticket summary and a read-only round-by-round Bracket preview, with the same Hit/Miss split, a list of the selected example’s pins, and a way back to the same ticket. Keep previews separate from the saved draft in Live and replay. Defer editable previews, pin-conditioned forecasts, playoffs, Build mode, and Pick consensus. Leave forecast calculation, real results, saved cards, target, and timeline selection unchanged.
- Support phones, keyboard navigation, and the existing English and Brazilian Portuguese UI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pickem-tracking`: Specify the shared Swiss hypothesis flow, direct discovery from either tab, decisive-match checks, and isolated read-only Bracket previews.

## Impact

- `js/app/pickem.js`, `js/app/scenario-swiss.js`, and their styles for the ticket disclosure, card focus, and Bracket preview, using the existing tracking endpoint and forecast selection from `js/app/core.js` and `js/tracking.js`.
- A cancellable search using `js/engine.js` Swiss progression and `js/picks.js` scoring, with tests alongside the engine and tracking suites.
- Runtime copy and accessible labels in `js/i18n/en.js` and `js/i18n/pt-BR.js`. No new dependencies, data migration, or changes to persisted formats.
