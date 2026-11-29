# Proposal

## Why

Friends should be able to use the simulator throughout a Major from their phones, without first making a card on a desktop. The existing narrow layouts help with reflow, but the Swiss builder and wide brackets still make core actions difficult on touchscreens.

## What Changes

- Keep My picks as the default and prioritize readable tickets, stage and timeline navigation, and tap-based comparisons.
- Let users create and edit Swiss and playoff cards on phones, including choosing, replacing, and removing picks without dragging.
- Offer a round-by-round Bracket view for what-if picks while retaining the full bracket as an overview. Keep existing what-if draft persistence and replay restrictions.
- Make the existing timeline results panel usable at phone widths for recording and correcting real results, visibly separate from what-if editing.
- Keep Odds and Model lab reachable without redesigning them. Hosting, distribution, cross-device sync, and changes to scoring or simulation rules are out of scope.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-layout`: Compact navigation and a phone-friendly round view with access to the full bracket.
- `pickem-tracking`: A touch-first card builder and readable tracking tickets on narrow screens.
- `stage-timeline`: Tap-based moment comparison and phone-friendly real-result entry.

## Impact

- Affects `index.html`, `css/styles.css`, the page, pick, bracket, timeline, and results renderers under `js/app/`, and the English and Brazilian Portuguese dictionaries.
- Reuses existing simulation, scoring, routing, and per-stage persistence; no new storage format, service, or runtime dependency is planned.
- Builds on the comparison behavior from `compare-pickem-timeline` and bracket draft behavior from `multi-stage-majors` without changing either workflow on desktop.
