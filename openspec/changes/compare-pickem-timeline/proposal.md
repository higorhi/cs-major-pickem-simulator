# Proposal

## Why

Stepping through the stage timeline replaces whole Pick’Em cards, making it hard to see which odds or pick outcomes changed. Players should be able to follow one round or compare two moments without losing their place.

## What Changes

- Update Swiss and playoff tracking tickets in place on timeline navigation; animate meaningful changes without moving the cards or interrupting interaction.
- Show the round when each pick first became a hit or miss, based only on real results visible at the selected point.
- Compare a clicked point with its preceding timeline point by default. Let players select an explicit range using a timeline drag or an accessible Compare control.
- Show the baseline and destination, the headline probability difference in percentage points, and which picks were decided in that interval.
- Keep in-place updates and comparison feedback scoped to My picks. No redesign of Bracket or Odds, new storage, or simulation rule changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pickem-tracking`: Stable tickets, selective updates, forecast deltas, and decision-round markers for both formats.
- `stage-timeline`: Accessible range selection alongside ordinary point navigation, with one destination viewing point.

## Impact

Touches the timeline, Swiss and playoff card renderers, shared odds cache integration, trend chart, styles, and English and Brazilian Portuguese copy. Reuses existing results, simulations, and static distribution; no new dependencies or saved-data format changes.
