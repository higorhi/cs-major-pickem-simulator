# Design

## Context

See proposal.md for motivation and the specs for required behavior. Current state that shapes the approach:

- Plain classic scripts, no build step. `scripts/bundle.mjs` inlines every `<script src>` and stylesheet in `index.html` order into `dist/pickem-simulator.html`, so new script files are bundled automatically as long as they are referenced from `index.html`.
- `js/engine.js` (Swiss), `js/model.js` (ratings → per-map win chances), `js/picks.js` (Swiss card scoring and optimiser) are pure UMD modules with node tests. `js/app.js` (~1,100 lines) holds all UI and assumes one stage per event file (`self.MajorEvents` entries with `teams` in seed order and indices as team ids).
- `playSwiss` already accepts `forced: Map("round:minIdx:maxIdx" → winner)`, used for scenario pins. Real results can reuse this keying.
- Monte Carlo runs simulate 5 VRS weights × N brackets into `Uint8Array` finish codes; everything downstream (finish table, card stats, sweep, sensitivity, optimiser) reads those codes.
- Valve’s supplemental rulebook confirms: invited teams are seeds 1–8 in Stages 2 and 3; playoff quarterfinals are 1v8 and 4v5 (one half), 2v7 and 3v6 (other half), seeded by final Stage 3 seed. Singapore uses a Bo5 grand final.

## Goals / Non-Goals

**Goals:**
- One data model and one UI pipeline for every stage type; adding Stage 3 or another Major is data entry.
- Real results flow through the existing codes-based pipeline with no special cases downstream.
- Keep the no-build, single-file-bundle property and the existing test style.

**Non-Goals:**
- Chaining stages (simulating Stage 3’s field from Stage 2 sims) and title odds before the playoff field is known.
- Third-place decider (does not affect Pick’Em or title odds).
- Fetching results or ratings automatically.
- A separate save file or a save-file import/export workflow.

## Decisions

### 1. One event file with shared teams and keyed references
`events/singapore-2026.js` pushes one object: `{ id, name, teams: { key: { name, logo, adjust? } }, stages: [ { id, label, type, format, seeds: [key…], ratings: { asOf: { vrs, hltv }, values: { key: { vrs, hltv } } }, results: [ { round, a, b, winner } ], cards } ] }`. Stages reference teams by short string key; the loader converts a stage into the existing index-based shape (teams in seed order) so engine, model and picks stay index-based.
- Alternative: JSON files — rejected, `fetch` fails on `file://` and in the bundled file.
- Alternative: one file per stage — rejected, duplicates team names/logos and makes event-level navigation awkward.

### 2. Real results reuse the forced-result mechanism
`playSwiss` gains a `fixed` map with the same key format as `forced`. Fixed results are applied first; pins (`forced`) only in the Scenario view. `simulateBatch` passes `fixed` to every bracket. Rounds fully covered by fixed results produce identical prefixes, so a later optimisation can play the prefix once and clone the state; not needed initially (fixed lookups are a Map hit per match).
- Alternative: store real results as a starting state (W-L, opponents) — rejected for now; it duplicates pairing logic and makes replay and cascade invalidation harder.

### 3. Series format as a per-stage rule
Swiss stages declare `format.series: "deciders-bo3" | "all-bo3"`; the engine takes a `bestOf(winsA, lossesA)` function built from it instead of the hard-coded rule. Playoffs declare `format.rounds: [3, 3, 5]`. A generic `seriesProb(p, n)` replaces the Bo3-only helper.

### 4. Playoff engine produces the same kind of codes
New pure module `js/playoffs.js`: `playBracket(prob, draw, { fixed, forced, bestOf })` returns per-team reach codes (0 = lost quarterfinal, 1 = lost semifinal, 2 = lost final, 3 = champion) plus a match trace. `simulateBracket` fills a `Uint8Array` exactly like `simulateBatch`, so the 5-weight sweep, odds view, tallies and memoisation are reused unchanged.

### 5. Card kinds behind one interface
Swiss and playoff cards implement the same small interface in `js/picks.js` (Swiss) and a new section for playoffs: layout, validity, per-bracket hit groups from codes, goals (each a predicate over hit groups), and auto-fill. Swiss goals: hits ≥ target, expected hits. Playoff hit groups: QF hits (code ≥ 1 for QF picks), SF hits (code ≥ 2), champion (code = 3); goals: QF ≥ 2, SF ≥ 1, champion, all three, expected hits.
- Playoff auto-fill is exhaustive: there are only 2⁴ × 2² × 2 = 128 consistent brackets, each scored on the same simulated brackets.
- Decided picks are derived from real results (team’s current record or elimination), not from simulations, so “already correct” is exact.

### 6. Scenario view enters real results through a mode toggle
The Scenario toolbar gets “What-if pins” vs “Enter real results”. In real-results mode a click on a team in a paired match fixes it as the real winner. After any change the stage is replayed with fixed results in round order; fixed results whose pairing no longer appears are removed and counted in a notice (cascade invalidation). App-entered results are stored per stage in `localStorage`; results shipped in the event file are read-only and take precedence.

### 7. Replay is just a filter on fixed results
Replay point `r` keeps fixed results with `round ≤ r` and runs the normal pipeline. It is UI state only (not persisted, not in the URL initially). Historical replay is a read-only bracket view: changing the point neither writes nor prunes saved pins or real results, and bracket editing controls (including Clear my picks and Undo) are unavailable. Offer a visible, keyboard-accessible “Back to latest” action that restores the live editing context with all current stage results and picks. The model check’s pre-stage odds are the `r = 0` run.

### 8. Routing and per-stage state
Hash `#<event>/<stage>/<page>`; legacy `#scenario` / `#lab` map to the default stage. Storage keys: shared `major-sim:settings` (upsets level, HLTV scale mode, bracket count, display prefs), per event `major-sim:<event>` (event-wide manual adjustments) and per stage `major-sim:<event>:<stage>` (cards, target, odds view, app results, adjustment overrides). Every stored object carries a `v` (format version); a small ordered list of migration steps upgrades older data on load, and a build never writes over data with a higher `v` than it knows. One-time copy-only migration reads the old `major-sim:singapore-2026-stage2` key (including real results entered before the restructure) into the new keys; its adjustments become event-wide values.

### 9. Split `app.js` into classic scripts on one namespace
`js/app/core.js` (state, helpers, storage, routing, stage loading, boot), `js/app/pickem.js`, `js/app/scenario-swiss.js`, `js/app/scenario-playoffs.js`, `js/app/lab.js`, `js/app/backtest.js`, sharing `window.App`. Loaded in that order from `index.html`; the bundler picks them up. Each view module registers `render(stage)` hooks so stage-type differences live in one place.
- Alternative: ES modules — rejected, they don’t load from `file://` and would need a real bundler.

### 10. Real results land before the restructure
Because Stage 2 starts the day after this plan, real-results entry is built first on the current single-stage app (engine `fixed` results, Scenario toggle, persistence under the existing storage key, simulations, decided picks). The later data-model and module split carry this code over unchanged in behavior; the migration moves its stored results to the per-stage key.
- Alternative: restructure first (cleaner, but no live entry for Stage 2’s opening days).

### 11. Manual adjustments are event-wide with per-stage overrides
A team’s adjustment (roster news, form) usually holds for the whole event, so it is stored once per team per event and applied in every stage; a stage can override it. Editing moves out of the ratings table into its own Team adjustments section so the event-wide vs override distinction is visible.
- Alternative: per-stage only — rejected, it forces re-entering the same news in every stage.

### 12. Cards stay editable
Cards are not locked when a stage starts (exploration tool). “Already N right” and the model check’s card hindsight therefore describe the card as currently saved.

### 13. Playoff Pick’Em is a connected bracket (verified)
Pick’Em guides and tools for Cologne 2026 and Singapore 2026 (SkinSniper “your quarterfinal winners move on to your semifinals”, Waxpeer rules “the team you pick moves on in your bracket”, CS.MONEY “if the team you picked to win the tournament is eliminated in the quarterfinals, your semifinal and final predictions will automatically be counted as incorrect”) agree that the seven playoff picks form one bracket. The playoff card therefore keeps the bracket rule and the 128-bracket exhaustive auto-fill. Singapore’s new third-place decider is not known to be part of Pick’Em and stays out of scope.

### 14. Model check computes exact match scores
Per real match and weight, the model’s probability of the actual winner is computed directly (series probability for that match’s format) from pre-stage ratings and the current upsets level — no simulation needed. Outcome-level comparisons and card hindsight use the replay `r = 0` simulation run.

### 15. Manual progression is the default; projections are a preview
Use a partial bracket in the interactive view without changing the complete-outcome contract used by Monte Carlo. Derive known fixtures and winners from real results at the current viewing point and explicit what-if pins. Reuse the Swiss pairing rules to produce the next round only after the current round is complete. In playoffs, use the fixed bracket topology to advance each winner independently; show placeholders for unknown participants and do not allow a pick until both teams are known.

Keep display state separate from pick state. “Show projected results” is view state only, not autosaved, and defaults off on every reload. When enabled, use the full-scenario engine to preview unresolved matches with favorites. Remove Sampled draw and its reroll controls from both Bracket formats, without changing Monte Carlo in Odds. Predictions do not write pins, real results, or Pick’Em cards. Do not show a complete-bracket card score for an incomplete manual bracket.

Use distinct icons and row treatments, not color alone or repeated text labels: a pin and solid highlight for an explicit pick, a trend icon and dashed outline for a projection, and a filled check badge for a real result. Provide a compact legend, tooltips, and accessible names. Clicking a projected favorite changes its marker to a pin even when the winner stays the same. Explain why the next Swiss round is empty with the number of unresolved matches in the blocking round; for a playoff slot, identify the feeding match. Offer a labeled, keyboard-accessible jump to the blocking round or feeding match. Keep scroll position on ordinary bracket updates, including when the next round appears; only move to the referenced content when the user activates the shortcut.

Keep picks keyed by round and unordered pair of teams. After an upstream result changes or a model change is committed, reconcile conditional pins against the updated favorites scenario, even when projections are hidden. Keep pins for unchanged matchups, regardless of probability changes, and clear pins for replaced matchups. Do not prune on intermediate slider values, a projection toggle, card or tab changes, or entering, moving through, or leaving replay. Show a short notice with the number of invalidated picks and the affected rounds. Real-result entry continues to use fixtures established by real results, independently of the preview. Preserve keyboard focus on the same logical control through rerenders; if it disappears or becomes disabled, move focus to a nearby meaningful control or heading without scrolling.

### 16. What-if drafts use the existing autosave
Autosave explicit pins in the existing versioned `localStorage` record for the current event and stage. Persist pin edits, invalidations, Clear my picks and Undo through the same path; do not write projected results or introduce a save file. If storage is unavailable, a read or write fails, or the newer-version guard prevents writes, keep the current working draft in memory under the same event/stage key. Preserve that draft across view and stage switches in the current page session and warn that the changes may be lost on reload; do not overwrite a newer-version record.

“Clear my picks” clears only the current stage’s what-if pins, not Pick’Em cards or shipped or app-entered real results. Offer Undo scoped to that clear and stage, restoring its pins without rolling back real results or overwriting newer pick edits. If subsequent changes make a pin ineligible, do not reintroduce it. Keep focus predictable when Clear or Undo makes its triggering control unavailable.

## Risks / Trade-offs

- [Our pairing logic differs from the real draw in some tie-break edge case, and the user cannot enter the real matchup] → Validate the engine against all 33 real Stage 1 pairings in a test before relying on it live; if a mismatch appears, fix the rule; as an escape hatch, results shipped in the event file define that round’s pairing.
- [Large surface (data model, routing, engine, two new views, backtest) delays the useful parts] → Tasks are phased so each phase ships on its own: real results on the current app (useful for Stage 2 immediately), then data model, module split and switcher, then Stage 1 replay and model check, then Stage 3 data, then playoffs.
- [Stage 3 format uncertain (rulebook: deciders Bo3; PGL/HLTV: all Bo3)] → Per-stage rule; confirm from PGL before entering Stage 3 data.
- [Pre-Stage-1 HLTV snapshot (Nov 23) may be hard to reconstruct exactly] → Use HLTV’s published ranking for that date; record the source URL in the event file; the model check shows snapshot dates.
- [Saved state lost during migration] → Migration only copies, never deletes, the old key.

## Migration Plan

1. Convert `events/singapore-2026-stage2.js` into `events/singapore-2026.js` (Stage 2 data unchanged) and switch `index.html` to it.
2. On first load, copy the legacy storage key into the new per-stage key and map legacy URL hashes.
3. Rollback: revert the commit; the old storage key is still present.

## Open Questions

- Navigation hierarchy (user feedback after groups 1–6): moved to the separate `ux-redesign` change.


- Stage 3 series rule for Singapore (all Bo3 vs deciders only): confirm from PGL’s announcement before Stage 3 data entry.
- Whether replay point should be shareable in the URL (can be added without changing the approach).
