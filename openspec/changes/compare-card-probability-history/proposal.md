# Proposal

## Why

The per-card sparklines are useful for spotting a change in direction, but their independent scales make it hard for friends to see who's ahead, when the lead changed, or how large the gap was. A shared chart gives the group a fair comparison without changing the tickets.

## What Changes

- Add an open-by-default, collapsible **Chance over time** chart on My picks, below the cards and above ranking dependence when that section is present. Show it when at least two complete cards and two reached timeline points are available.
- Plot all complete cards in the current stage on one 0–100% axis using their names and card colors. Keep the existing per-card sparklines.
- Show the full reached history from Picks lock, keep a partial Live point separate from completed rounds, and mark the current viewing point. Let users inspect everyone's values for a round without navigating away or changing the timeline.
- Use a compact, responsive legend and keep exact values readable by mouse, touch, and keyboard, including when lines overlap or simulations are pending.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-layout`: Place the shared probability-history chart within My picks.
- `pickem-tracking`: Compare complete cards' headline probabilities over time at a shared scale and make each reached point inspectable.

## Impact

Touches My picks markup and styles, the shared trend data and simulation-cache integration, English and Brazilian Portuguese strings, documentation, and tests. No changes to scoring, saved data, stage navigation, or dependencies.
