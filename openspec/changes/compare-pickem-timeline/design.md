# Design

## Context

`js/app/timeline.js` currently calls the scenario and card renderers and requests a simulation on each navigation. `js/app/pickem.js` and `js/app/pickem-playoffs.js` replace `#cards` markup even when only forecasts or real progress changed. `js/app/core.js` already caches simulations by stage inputs and fixed results, and `js/app/trend.js` reuses those reads for earlier time points. The Swiss and playoff rule helpers report whether a pick is decided, but not when it first became decided.

## Goals / Non-Goals

- Keep ticket, pick-tile, and timeline control identity stable when only the viewing point changes.
- Use one comparison model for Swiss and playoff tickets without changing the simulation or scoring rules.
- Do not couple this to the Bracket renderer, Odds presentation, a framework migration, or new persisted state.

## Decisions

### Separate rendering structure from updating values

Mount keyed ticket and slot markup on stage, mode, locale, or card-structure changes. On viewing-point, comparison, or simulation updates, patch the existing tracking widgets: headline and delta, progress counts, open chances, decision classes and marker text, and the relevant chart elements. Use stable slots for values that can appear or disappear, including pending states, to avoid layout jumps. Keep existing editing and drag-and-drop behaviors; a builder refactor is not required. Neither a comparison range nor moving the trend cursor warrants a wholesale DOM replacement.

### Derive comparison from named points, not the last paint

Store explicit range selection transiently for the current event and stage. The default pair uses the preceding reached point, not the point previously viewed. Normalize explicit endpoints chronologically and sort before committing; clicking, clearing, or canceling should never navigate as a side effect of an uncommitted drag. Patch timeline control state in place and preserve focus between endpoint selections. Use ordinary Compare-button activation and point buttons as the fallback on touch and keyboard; the drag shortcut must not prevent touch scrolling. Escape cancels an uncommitted selection.

Each endpoint resolves to a real-results cut and a simulation cache key. Picks lock always has an empty real-results cut. Point selections in My picks and explicit range endpoints use completed-round snapshots; this avoids silently including part of the following round under an “After R2” label. With no period selected, Live uses all entered results without a comparison baseline, delta, or comparison highlight. Back to live clears the selection; Clear comparison leaves its destination selected. The other pages continue to follow their existing single viewing point.

### Keep facts separate from forecasts

Walk real results in round order and use the same Swiss and playoff pick-status rules at each prefix to find the first non-open state. Only use results visible at the destination, and include a concise localized reason where available. Emphasize decisions in the comparison interval, not all existing markers. Compute both forecasts for the same currently displayed card, target or playoff metric, and odds settings. Use the existing cached runs where possible; when a required run is missing, request or reuse its pending work instead of substituting another point's data. Keep the destination and the baseline keys with the update and reject stale results after navigation, stage/card edits, or settings changes.

### Animate selectively

Reuse or extend the existing number animation on stable headline nodes. Interrupt an old animation from the value currently displayed when a new one starts. Keep the semantic delta tied to the comparison baseline, which may differ from the previous on-screen value. Keep a distinct static outline on decisions in range, and animate briefly on entry; don't pulse every open pick. Let card stats take their natural space. Animate existing widgets from their previous position, fade newly visible widgets in, and animate card-header height changes. Reduced motion retains the numeric and status information and static highlight without motion. Localize labels and format percentage-point changes consistently.

## Risks / Trade-offs

- [A late cache result appears to belong to another point] → Match both expected endpoint keys before showing a delta and label retained forecasts as updating.
- [An explicit end point is mistaken for the latest partial round] → Use exact completed-round snapshots for explicit comparisons and distinguish the ordinary live view in the label.
- [A gesture triggers both a range and a click, or steals touch scrolling] → Commit once on valid release, suppress its synthetic click, and provide tap/keyboard controls without requiring drag.
- [Animated numbers obscure the direction or meaning of a change] → Keep the labeled delta and round markers visible after motion, and verify the reduced-motion path.

## Migration Plan

No saved-state changes. Existing cards, real results, and simulator bookmarks remain valid. The comparison resets when the event or stage changes.
