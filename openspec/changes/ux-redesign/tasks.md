# Tasks

## 1. Theme and shell

- [x] 1.1 Add the glass theme (tokens, blurred fixed backdrop with orange/blue glow, glass panels, `@supports` fallback) and the CS2 logo header; verify with a Playwright screenshot against the prototype and a contrast check of body text on panels (WCAG AA)
- [x] 1.2 Embed `assets/brand/*` in the bundle like team logos; verify the bundled file shows logo and background with the network disabled
- [x] 1.3 Add a “liquid glass” refraction layer to the header, stage zone and page tabs (SVG displacement filter through `backdrop-filter`, Chrome only) with plain glass elsewhere; verify in Chrome that the effect shows and that Safari/Firefox-style fallback (feature detection off) still renders plain glass
- [x] 1.4 Add a motion system: logarithmic (fast-in, slow-out) easing tokens, height animations for expand / collapse (builder, ranking verdict, drawer, details), page-change and timeline transitions, number count-up on headline chances, and `prefers-reduced-motion` support; verify with a Playwright check that animations finish and are skipped under reduced motion

## 2. Layout and pages

- [x] 2.1 Restructure the page: header, stage switcher, timeline area, page tabs, then four sections (My picks, Bracket, Odds, Model lab), re-parenting existing panels by id; verify with a Playwright pass that every panel renders on its page with no console errors
- [x] 2.2 Routing for `picks`, `bracket`, `odds`, `model` with My picks as default and old `scenario` / `lab` links rewritten; verify with a Playwright test opening each URL form
- [x] 2.3 Replace long help paragraphs with “?” tips and move the ranking chart into a collapsed “Does my card depend on which ranking you trust?” section with its one-line verdict; verify visually and that the chart still updates
- [x] 2.4 Move “Odds from” into a header ranking chip (menu) and keep it in Model lab; verify both stay in sync

## 3. Stage timeline

- [x] 3.1 Build the timeline component (points per stage type, reached points from real results, viewing point = replay state, unreached points disabled with explanation, matches-played summary); remove the Replay buttons from the bracket toolbar; verify on Stage 1 (finished) that clicking After R4 updates My picks, Bracket and Odds, and on a live stage that future points are disabled

## 4. Results entry

- [x] 4.1 Add the results drawer (`js/app/results.js`): open-round match list with series length, winner buttons, earlier rounds collapsible for corrections, shipped results read-only, cascade notice; verify by recording a full round in the browser and seeing the timeline advance and the button change to the next round
- [x] 4.2 Keep the bracket’s “record real results” shortcut on the Bracket page in sync with the drawer and timeline; verify both directions in the browser

## 5. Picks lock, build and tracking

- [x] 5.1 Derive lock state and mode (build / tracking / edit after lock); show the Locked badge and the edit note; verify with tests for the lock rule and in the browser on upcoming, live and finished stages
- [x] 5.2 Add the lock simulation run (no results, 20k per weight, cached) and use it for build mode, the team pool at Picks lock and Maximize (Swiss and playoffs); verify with a test that Maximize returns the same card at every viewing point and that a finished stage at Picks lock shows no 100% / 0% pool values
- [x] 5.3 Rebuild cards as tickets in tracking mode (headline chance at the viewing point, right / wrong / open counts, pick status with live chances, builder and pool hidden) for Swiss and playoff cards; move the what-if score to the Bracket page; verify with screenshots on Stage 1 at After R2 and After R4

## 6. Chance over time

- [x] 6.1 Add the trend scheduler (one run per reached point at 20k per weight, queued after the viewing run, cancelled on result or settings changes, cached by settings and results prefix); verify with tests for cache keys and cancellation
- [x] 6.2 Draw each card’s trend line with pending points, the viewing point highlighted and hover values; verify on Stage 1 that the trend has six points and matches the headline chance at each viewing point
- [x] 6.3 Share one cached run per timeline point between the headline, trend, pool, Odds and Maximize (no re-simulation on revisits, no trend wobble); verified in the browser: after the trend fills, clicking R1, R2, R4, Lock and Final is instant, the trend line is unchanged and each headline equals its trend dot

## 7. Feedback round (after first use)

- [x] 7.0a Pool dims teams already on the active card (with a check); verified by dropping NAVI on Card A in the browser
- [x] 7.0b Maximize only on cards with empty picks; verified that full cards show no Maximize and a cleared card shows it again
- [x] 7.0c “Edit picks” / “Done editing” always available; complete cards open as tickets; the first result closes an open builder; verified in the browser and with unit tests for the mode rules
- [x] 7.0d Model lab rearranged into two balanced columns (settings + ratings | adjustments + explainer) with head-to-head full width; verified column heights within ~200 px
- [x] 7.0e USCG synthwave wordmark centred in the header (embedded Audiowide, OFL), page title and favicon; verified the font loads offline in the bundle
- [x] 7.0f Renamable cards (title input, saved per stage, short tags on chips and badges) and up to 8 cards per stage for tracking friends; verified renaming mid-simulation, the limit, and names/picks after closing and reopening the page
- [x] 7.0g Export / import of cards only (share code `USCG1:…` or `.json` file, Add or Replace, validation and duplicate names); verified with unit tests and a two-browser test on the offline bundle (copy, download, import by code and by file, reload)

## 8. Integration

- [x] 8.1 Playwright journey tests: (a) build and maximize picks before a stage, (b) enter a round of results and read the updated card, (c) on a finished stage, see the card’s chance after round 4 in one click; record clicks and scroll needed; run `npm test`, bundle, open the bundle offline, update the README and screenshots
