# Design

## Context

`js/app/trend.js` currently derives round sweeps and updates each mounted `.trend` with that card's headline probability. `js/app/core.js` keys shared runs by model inputs and exact fixed results, and deduplicates in-flight runs. `js/app/pickem.js` can render only the active card in the compact builder, so mounted cards are not a reliable list of chart series. The My picks panel in `index.html` already has a full-width slot between the card grid and the optional ranking-dependence disclosure. See `proposal.md` for motivation and the spec deltas for behavior.

## Goals / Non-Goals

**Goals:** Share snapshot resolution and forecasts with the existing sparklines, keep phone and desktop inspection usable with up to eight cards, and update the chart without losing focus or changing the timeline.

**Non-Goals:** No separate simulation pipeline, saved odds history, revised scoring, spoiler-mode controls, or navigation through the plot. The chart is not a results leaderboard; it compares today's configured card forecasts across recorded result snapshots.

## Decisions

### Derive chart data from stage state, not rendered cards

Build a shared trend dataset in the existing trend path: stable point keys and localized labels, a viewing-point key, and per-card values for each point. Enumerate complete cards from `state.cards` in card order. Reuse the card completeness rules, `CARD_COLORS`, and Swiss and playoff headline forecast helpers, so changes to target, picks, or odds weight are reflected consistently. The per-card renderer consumes the relevant subset of the shared data and retains its existing autoscale, labels, and Live/selection behavior. Do not scrape DOM or infer values from the sparklines' SVG coordinates.

### Use exact completed-round cuts and a distinct partial Live cut

Use the existing timeline labels and `resultsUpTo` for completed snapshots, with an empty cut at lock. Detect a partial Live point from real results beyond the completed cutoff, independent of replay; use the exact current results for that point. Map the viewing marker to the existing timeline destination, including explicit comparisons, or the latest completed/partial point in Live. Reuse `cachedRun`/`getRun` and the existing background scheduler, extending its point list for a missing partial Live run as needed. Do not substitute `state.many.data` when its key does not match a requested cut. Resolve current state again on completion and ignore superseded pending callbacks. A missing value stays null, a real 0% is plotted, and segments never bridge a gap.

### Use a responsive SVG with an adjacent HTML readout

Keep the chart in a native disclosure in `#pickemPanel`. Use a restrained glass-panel treatment, subtle reference gridlines, solid straight segments and points, and a vertical viewing marker. Use evenly spaced stage checkpoints, not calendar dates, and retain scale endpoints on small screens. Rather than drawing per-line tooltips or labeling every line inside the plot, use a compact readout showing each name, color swatch, and localized value for the inspected checkpoint. On a phone the readout stacks below the chart; use short axis labels when needed but give controls and the readout full localized point names. Label the metric for Swiss (including target) or playoffs. On desktop, legend hover or focus emphasizes one line without hiding the others; use the same names and values when lines coincide. Native SVG and HTML keep the offline bundle dependency-free.

### Keep inspection separate from timeline navigation

Point controls support mouse hover, tap, and keyboard without requiring precise line targeting. Default the readout to the current viewing point; distinguish a preview or explicitly inspected point from the viewing marker with text as well as position. A change to the timeline destination or stage resets inspection to that destination, while asynchronous values update in place without resetting an otherwise valid inspection. Preserve focus, disclosure state, and scroll position during ordinary updates; derive transient chart state locally, without new routes or saved state.

## Risks / Trade-offs

- [Eight series, identical picks, or many lines at 0%/100% can be hard to distinguish] → Use named readout rows and line emphasis; leave the scale fixed and do not offset equivalent values artificially.
- [Fetching a Live forecast while replaying could duplicate work or show stale odds] → Use the shared scheduler and exact cache keys; cover results changes and replay during a partial round with regression tests.
- [Long names and translated round labels can crowd a narrow screen] → Keep exact values outside the plot, let names wrap, and verify the narrow layout and visible keyboard focus in both locales.

## Migration Plan

No migration or data-format change. The chart can ship in the normal static and offline builds; reverting it does not affect saved cards, results, or settings.
