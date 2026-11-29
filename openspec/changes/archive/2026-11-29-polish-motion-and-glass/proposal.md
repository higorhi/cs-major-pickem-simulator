# Proposal

## Why

The simulator already animates page entrances, bracket reveals, and tracking cards, but placing a pick can still feel like one view abruptly replaces another. Its frosted navigation already has an experimental backdrop warp; trying a more focused lens in the actual UI will show whether refraction adds anything over well-lit frosted glass.

## What Changes

- **Pick feedback:** apply the approved Swiss team-logo transfer with a destination settle for click and keyboard placement, and a short snap from the drag ghost. Use local feedback when the transfer would be hard to follow.
- **Tab glass:** apply the approved 420 ms sliding pill with edge refraction. Sample the simulator’s own artwork and glows with Canvas instead of relying on native SVG backdrop displacement, which did not render on the reviewer's setup.
- Keep edits and navigation immediate. Keep labels crisp and preserve reduced-motion, frosted, and opaque alternatives. The standalone demos already provided the comparison; ship the chosen treatments without in-app variant selectors.
- Leave results-drawer updates, broader header changes, playoff pick motion, and refraction on data panels out of this first pass.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-layout`: Give page-tab selection a distinct glass treatment with readable fallbacks and reduced-motion behavior.
- `pickem-tracking`: Give Swiss builder placements clear destination feedback without changing how picks are edited or saved.

## Impact

Touches tab markup in `index.html`, navigation in `js/app/core.js`, Swiss builder interactions in `js/app/pickem.js`, shared styling in `css/styles.css`, and a reusable Canvas backdrop sampler. No new runtime dependencies, saved-state changes, routes, or network assets; the single-file bundle remains offline-capable.
