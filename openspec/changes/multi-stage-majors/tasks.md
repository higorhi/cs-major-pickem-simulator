# Tasks

## 1. Event and stage data model

- [ ] 1.1 Add an event loader that validates an event (`teams` map, `stages[]`, team counts 16/8, unknown or duplicate keys) and converts a stage into the index-based shape the engine uses; verify with node tests for a valid event and each error case
- [ ] 1.2 Derive stage status (upcoming / live / finished, plus “teams not set”) from results and seeds; verify with node tests for each status
- [ ] 1.3 Create `events/singapore-2026.js` with Stage 2 converted from `events/singapore-2026-stage2.js` (same seeds, ratings, dates, cards) and placeholder Stage 1, Stage 3 and Playoffs entries; remove the old file; verify the existing engine tests pass against the converted Stage 2
- [ ] 1.4 Update the README’s “adding an event” section to the new format; verify the documented example passes the loader test

## 2. Split the UI into modules

- [ ] 2.1 Split `js/app.js` into `js/app/core.js`, `pickem.js`, `scenario-swiss.js`, `lab.js` on a shared `window.App` namespace with no behavior change; verify `npm test`, a Playwright smoke check of both pages (no console errors, drag-and-drop and Maximize still work) and `npm run bundle` producing a working single file

## 3. Stage navigation and per-stage state

- [ ] 3.1 Add the stage switcher with status badges under the header and the event dropdown (hidden with one event); verify in the browser that switching stages swaps Pick’Em teams, bracket and simulations
- [ ] 3.2 Implement hash routing `#<event>/<stage>/<page>` with defaults (first live, else first upcoming with teams, else last) and correction of unknown values; map legacy `#scenario` / `#lab`; verify with a Playwright test opening each URL form
- [ ] 3.3 Split storage into shared settings and per-stage state, with a copy-only migration from the legacy Stage 2 key; verify with a test that seeds the legacy key and checks the cards appear on Stage 2, and that the upsets level is shared while cards are not
- [ ] 3.4 Show each stage’s rating snapshot dates in About and hide simulations for stages whose teams are not set; verify in the browser on the Stage 3 placeholder

## 4. Engine: per-stage formats and fixed results

- [ ] 4.1 Replace the hard-coded Bo3 rule with a per-stage series rule (`deciders-bo3`, `all-bo3`) and a generic best-of-N probability; verify with tests that all-Bo3 stages play Bo3 in round 1 and that `seriesProb(p, 5)` matches the closed form
- [ ] 4.2 Add `fixed` results to `playSwiss` / `simulateBatch` (applied before pins); verify with tests that fixed results appear in every simulated bracket, that a team with three fixed losses is always eliminated at its record, and that round sizes and finish counts stay valid
- [ ] 4.3 Validate shipped results against the pairing rules and surface ignored ones as warnings; verify with a test feeding a deliberately wrong pairing

## 5. Real results in the app (Stage 2 live)

- [ ] 5.1 Add the Scenario toolbar toggle “What-if pins” / “Enter real results”, distinct styling and legend for real results, pins and simulated matches; verify in the browser that a real result restyles the match and pins remain hypothetical
- [ ] 5.2 Persist app-entered results per stage, merge with shipped results (shipped win), and apply cascade invalidation with a notice when an earlier result changes; verify with tests for merge precedence and invalidation counts, and a reload check in the browser
- [ ] 5.3 Feed fixed results into all simulations (sweep, odds view, insights, sensitivity, Scenario) with automatic re-run; verify in the browser that entering a result changes finish odds and that eliminated teams show 100% at their record
- [ ] 5.4 Show decided picks on Swiss cards (correct / wrong / open, “already N right”, target reached); verify with node tests for pick-status derivation and in the browser on a card with a decided 0–3 pick

## 6. Stage 1: data, replay and model check

- [ ] 6.1 Enter Singapore Stage 1 teams, seeds, logos, all 33 results, and pre-stage ratings (VRS Nov 2 cutoff, HLTV Nov 23) with source URLs; verify the loader accepts it and the stage shows Finished
- [ ] 6.2 Add a test that replays Stage 1’s real results through the pairing engine and asserts every one of the 33 real pairings matches; fix any rule discrepancy it reveals
- [ ] 6.3 Add the replay control (before round 1 … latest) filtering fixed results by round; verify in the browser that “after round 2” fixes only rounds 1–2 and “latest” restores all
- [ ] 6.4 Implement model-check metrics (per-weight log loss, Brier, favourite-win rate; probability of each team’s actual finish; card hindsight) and the panel with sample-size warning and snapshot-date guard; verify metrics with node tests on a hand-computed two-match example and the panel in the browser for Stage 1

## 7. Stage 3

- [ ] 7.1 Confirm Singapore Stage 3’s series rule from PGL, then enter Stage 3 teams (invited seeds 1–8, Stage 2 qualifiers 9–16 by final Stage 2 seed), ratings and format once Stage 2 ends; verify the loader accepts it, the stage switches from “teams not set” to Upcoming, and round-1 matches use the declared series length

## 8. Playoffs

- [ ] 8.1 Implement `js/playoffs.js` (fixed bracket 1v8/4v5 and 2v7/3v6, per-round best-of, fixed results and pins, reach codes, batch simulation); verify with tests that title odds sum to 1 per weight, a fixed quarterfinal is respected, and the Bo5 final matches the closed form
- [ ] 8.2 Add playoff card kind (consistent 7-pick bracket with dependent-pick clearing, three Valve goals plus all-three, exhaustive Maximize for each goal, decided picks); verify with node tests for goal scoring on hand-built brackets and that exhaustive search beats or ties every enumerated bracket
- [ ] 8.3 Build the playoff Scenario bracket view (favorites / sampled draw, pins, real results) and the playoff Simulations page (round-odds table; Swiss-only widgets hidden); verify in the browser with the Playwright smoke check on the playoff stage
- [ ] 8.4 Extend the cards-across-weights chart and Pick’Em panel to playoff cards (main metric = all three goals); verify in the browser with two playoff cards
- [ ] 8.5 Enter the Singapore playoff seeds and ratings once Stage 3 ends; verify the stage shows Upcoming with correct quarterfinals

## 9. Integration

- [ ] 9.1 Run `npm test`, a Playwright pass over every stage and page (no console errors), `npm run bundle`, and open the bundled file from disk to confirm all stages work offline; update README feature list
