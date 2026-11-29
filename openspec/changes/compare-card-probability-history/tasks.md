# Tasks

## 1. Shared forecast history

- [x] 1.1 Derive keyed completed and partial Live checkpoints and the viewing marker from the stage timeline. Reuse the shared run cache and scheduler with exact cuts; extend `tests/tracking.test.js` or add focused trend tests for replay with a partial round, no duplicate Live at a round boundary, explicit comparison, and pending or stale runs after results or settings change.
- [x] 1.2 Compute named, colored series from complete stage cards with the existing headline forecast helpers, retaining the sparkline presentation and point behavior. Test Swiss targets, playoff goals, real zero versus pending, inclusion of non-mounted compact cards, and series updates after card edits or odds-view changes.

## 2. My picks chart and interaction

- [x] 2.1 Mount the collapsible chart below the cards, render a responsive 0–100% SVG and a timeline viewing marker, and patch the plot without replacing the disclosure. Verify placement, default expansion and collapse, visibility thresholds, aligned checkpoints, and visible gaps with incomplete data.
- [x] 2.2 Add the named point readout, desktop legend emphasis, and mouse, keyboard, and touch inspection without timeline navigation. Verify overlapping odds, focus retention on async updates, and all eight cards with long names on a narrow viewport. Add English and Brazilian Portuguese strings, run the localization tests, and update the My picks section of `README.md` to explain the shared chart and its forecast inputs.

## 3. Integration verification

- [x] 3.1 Run `npm test` and `npm run bundle`. Smoke-test the app and offline bundle for Swiss and seeded playoffs, including partial Live versus replay, pending forecasts, card sparklines, and the ranking-dependence panel. Check desktop and phone layouts, keyboard-only inspection, and both locales.
