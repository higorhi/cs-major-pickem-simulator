# Tasks

## 1. Real results on the current app (Stage 2 live)

- [x] 1.1 Replace the hard-coded Bo3 rule with a series rule (`deciders-bo3`, `all-bo3`) and a generic best-of-N probability; verify with tests that an all-Bo3 rule plays Bo3 in round 1 and that `seriesProb(p, 5)` matches the closed form
- [x] 1.2 Add `fixed` results to `playSwiss` / `simulateBatch` (applied before pins); verify with tests that fixed results appear in every simulated bracket, that a team with three fixed losses is always eliminated at its record, and that round sizes and finish counts stay valid
- [x] 1.3 Add the Scenario toolbar toggle “What-if pins” / “Enter real results”, distinct styling and legend for real results, pins and simulated matches; verify in the browser that a real result restyles the match and pins remain hypothetical
- [x] 1.4 Persist app-entered results (under the current storage key) and apply cascade invalidation with a notice when an earlier result changes; verify with tests for invalidation counts and a reload check in the browser
- [x] 1.5 Feed fixed results into all simulations (sweep, odds view, insights, sensitivity, Scenario) with automatic re-run; verify in the browser that entering a result changes finish odds and that eliminated teams show 100% at their record
- [x] 1.6 Show decided picks on Swiss cards (correct / wrong / open, “already N right”, target reached); verify with node tests for pick-status derivation and in the browser on a card with a decided 0–3 pick
- [x] 1.7 Bundle and copy to `~/Downloads/pickem-simulator.html`; verify the bundled file opened from disk can enter a result and re-run

## 2. Event and stage data model

- [x] 2.1 Add an event loader that validates an event (`teams` map, `stages[]`, team counts 16/8, unknown or duplicate keys) and converts a stage into the index-based shape the engine uses; verify with node tests for a valid event and each error case
- [x] 2.2 Derive stage status (upcoming / live / finished, plus “teams not set”) from results and seeds; verify with node tests for each status
- [x] 2.3 Create `events/singapore-2026.js` with Stage 2 converted from `events/singapore-2026-stage2.js` (same seeds, ratings, dates, cards; adjustments become event-wide team values) and placeholder Stage 1, Stage 3 and Playoffs entries; remove the old file; verify the engine tests pass against the converted Stage 2
- [x] 2.4 Add results validation against the pairing rules for shipped results, surfacing ignored ones as warnings; verify with a test feeding a deliberately wrong pairing
- [x] 2.5 Update the README’s “adding an event” section to the new format; verify the documented example passes the loader test

## 3. Split the UI into modules

- [x] 3.1 Split `js/app.js` into `js/app/core.js`, `pickem.js`, `scenario-swiss.js`, `lab.js` on a shared `window.App` namespace with no behavior change; verify `npm test`, a Playwright smoke check of both pages (no console errors; drag-and-drop, Maximize and real-results entry still work) and `npm run bundle` producing a working single file

## 4. Stage navigation and per-stage state

- [x] 4.1 Add the stage switcher with status badges under the header and the event dropdown (hidden with one event); verify in the browser that switching stages swaps Pick’Em teams, bracket, results and simulations
- [x] 4.2 Implement hash routing `#<event>/<stage>/<page>` with defaults (first live, else first upcoming with teams, else last) and correction of unknown values; map legacy `#scenario` / `#lab`; verify with a Playwright test opening each URL form
- [x] 4.3 Split storage into shared settings, per-event adjustments and per-stage state (cards, target, odds view, app results, overrides) with a copy-only migration from the legacy Stage 2 key, including results entered in group 1; verify with a test that seeds the legacy key and checks cards and results appear on Stage 2 and adjustments become event-wide
- [x] 4.4 Add a format version to every stored object, an ordered migration list, and the “newer data, don’t overwrite” guard with notice; verify with tests that v1 data upgrades to the current version and that a build refuses to overwrite data with a higher version
- [x] 4.5 Merge shipped and app-entered results per stage (shipped win, conflicts reported); verify with a merge-precedence test
- [x] 4.6 Show each stage’s rating snapshot dates in About and hide simulations for stages whose teams are not set; verify in the browser on the Stage 3 placeholder

## 5. Team adjustments section

- [x] 5.1 Move manual adjustments out of the ratings table into a Team adjustments section showing event-wide values, current-stage overrides and a clear-override control; apply event-wide values plus overrides in every simulation; verify with a test that an event-wide value reaches another stage and an override stays local, and in the browser that the section updates the simulations

## 6. Stage 1: data, replay and model check

- [x] 6.1 Enter Singapore Stage 1 teams, seeds, logos, all 33 results (from Liquipedia’s Stage 1 page, cross-checked with HLTV, with attribution) and pre-stage ratings (VRS Nov 2, HLTV Nov 23) with source URLs; verify the loader accepts it and the stage shows Finished
- [x] 6.2 Add a test that replays Stage 1’s real results through the pairing engine and asserts every one of the 33 real pairings matches; fix any rule discrepancy it reveals
- [x] 6.3 Add the replay control (before round 1 … latest) filtering fixed results by round; verify in the browser that “after round 2” fixes only rounds 1–2 and “latest” restores all
- [x] 6.4 Implement model-check metrics (per-weight log loss, Brier, favourite-win rate; probability of each team’s actual finish; card hindsight on current cards) and the panel with sample-size warning and snapshot-date guard; verify metrics with node tests on a hand-computed two-match example and the panel in the browser for Stage 1

## 7. Stage 3

- [ ] 7.1 Confirm Singapore Stage 3’s series rule from PGL, then enter Stage 3 teams (invited seeds 1–8, Stage 2 qualifiers 9–16 by final Stage 2 seed), ratings and format once Stage 2 ends; verify the loader accepts it, the stage switches from “teams not set” to Upcoming, and round-1 matches use the declared series length

## 8. Playoffs

- [x] 8.1 Verify in the game (or Valve’s Pick’Em page) whether playoff semifinal and final picks must come from earlier picks; if not, update the pickem-cards spec delta before continuing; record the finding in design.md
- [x] 8.2 Implement `js/playoffs.js` (fixed bracket 1v8/4v5 and 2v7/3v6, per-round best-of, fixed results and pins, reach codes, batch simulation); verify with tests that title odds sum to 1 per weight, a fixed quarterfinal is respected, and the Bo5 final matches the closed form
- [x] 8.3 Add the playoff card kind per the verified rules (7 picks, dependent-pick clearing if picks form a bracket, three Valve goals plus all-three, exhaustive Maximize for each goal, decided picks); verify with node tests for goal scoring on hand-built brackets and that exhaustive search beats or ties every enumerated card
- [x] 8.4 Build the playoff Scenario bracket view (favorites / sampled draw, pins, real results) and the playoff Simulations page (round-odds table; Swiss-only widgets hidden); verify with the Playwright smoke check on the playoff stage
- [x] 8.5 Extend the cards-across-weights chart and Pick’Em panel to playoff cards (main metric = all three goals); verify in the browser with two playoff cards
- [ ] 8.6 Enter the Singapore playoff seeds and ratings once Stage 3 ends; verify the stage shows Upcoming with correct quarterfinals

## 9. Integration


- [ ] 9.1 Run `npm test`, a Playwright pass over every stage and page (no console errors), `npm run bundle`, and open the bundled file from disk to confirm all stages work offline; update the README feature list

## 10. Manual bracket progression and optional projections

- [x] 10.1 Derive partial Swiss fixtures from real results and pins, using existing pairing rules; test that an incomplete round does not populate the next round and completing it yields the same pairings as the full engine with the same results
- [x] 10.2 Derive partial playoff fixtures from real results and pins; test independent feeder advancement, unselectable incomplete fixtures, and no champion before a final winner
- [x] 10.3 Render both formats in manual mode by default and add the localized off-by-default “Show projected results” checkbox; remove Sampled draw and reroll from the Bracket view and verify that the favorites preview honors pins and real results without creating picks or changing Monte Carlo odds
- [x] 10.4 Reconcile pins after upstream outcomes or committed model changes; test unchanged pairings, replaced pairings, hidden projections, and intermediate slider values, and show a localized count when picks are cleared
- [x] 10.5 Smoke-test both formats in the browser with and without real results, including replay, real-result entry restrictions, and the complete-bracket card score; run `npm test` and `npm run bundle`
- [x] 10.6 Add distinct visual markers for user picks, projections, and real results, with a localized legend, tooltips, and accessible names; verify that pinning the projected favorite changes its marker
- [x] 10.7 Add localized Swiss round progress counts and playoff feeder placeholders; verify that each updates or disappears as the relevant matches are decided
- [x] 10.8 Autosave what-if pins in existing versioned `localStorage` per event and stage, with a warned in-memory fallback; test reload, stage isolation, failed reads/writes and the newer-version guard. Verify preview defaults off after reload and no save file is required
- [x] 10.9 Make historical replay read-only and add “Back to latest”; verify that card and tab switches, preview toggles and replay entry, scrubbing and exit never prune pins, and that returning to latest restores the current bracket and editing controls
- [x] 10.10 Add stage-scoped “Clear my picks” and Undo; verify both update the draft and leave Pick’Em cards and shipped and app-entered real results intact. Extend the invalidation notice to include affected rounds as well as the number of cleared pins
- [x] 10.11 Explain what blocks the next Swiss round or playoff slot and add a keyboard-accessible jump to the blocker; verify that bracket updates do not autoscroll and that keyboard focus is preserved or moved to a sensible fallback when a control disappears
