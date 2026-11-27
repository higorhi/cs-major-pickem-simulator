# Proposal

## Why

The simulator only knows one stage of one Major (Singapore Stage 2) and assumes nothing has been played yet. A Major is four stages run back to back (Stage 1 Nov 24–27, Stage 2 Nov 28–Dec 1, Stage 3 Dec 2–6, Playoffs Dec 10–13 for Singapore), each with its own Pick’Em challenge, and the most useful moments to consult the simulator are during a stage, once some results are in. Stage 1 has just finished, so it is also the first chance to check which ranking (HLTV or VRS) actually predicted the results better.

## What Changes

- Events become a list of **stages** (Swiss or playoffs), each with its own seeded teams, rating snapshot (with dates), format rules, real results so far, status (upcoming / live / finished) and default Pick’Em cards. Teams (names, logos) are shared across an event’s stages.
- New **stage switcher** under the header (Stage 1 · Stage 2 · Stage 3 · Playoffs with status badges), an event dropdown, and the existing Scenario / Simulations & Model tabs. The URL records event, stage and page so links open the exact view.
- **Real match results**: a stage can record finished matches. The bracket shows them as locked, and every simulation (Monte Carlo, scenario view, Pick’Em odds, VRS-weight sweep) plays only the remaining matches. Cards show picks already decided.
- **Team adjustments**: manual Elo adjustments become one value per team for the whole event, with optional per-stage overrides, edited in their own settings section.
- **Replay**: step a stage round by round and watch odds and card chances change as results come in.
- **Model check**: for a finished stage, score each VRS weight (0–100%) against what actually happened using pre-stage rating snapshots, with a clear small-sample warning.
- **Stage 3** support as data (same Swiss engine), including a per-stage series-format rule because sources disagree on whether Stage 3 is all Bo3.
- **Playoffs**: an 8-team single-elimination engine (Bo3, Bo5 grand final), a bracket view, title odds, and a playoff Pick’Em card (4 quarterfinal, 2 semifinal and 1 final pick) scored against Valve’s three playoff challenges.
- Singapore Stage 1 (with results), Stage 2 (existing data, results as they happen), Stage 3 and Playoffs are added as data.
- **BREAKING** (internal): the event module format changes from one stage per file to one event with `stages[]`. Saved browser state (cards, settings) is migrated per stage; the existing Stage 2 module is converted.
- Out of scope: chaining stages into one simulation (“chance to win the Major”), past Majors, automatic result fetching.

## Capabilities

### New Capabilities
- `event-structure`: how an event, its stages, teams, rating snapshots, format rules and statuses are described and loaded.
- `stage-navigation`: choosing event, stage and page; status badges; URL routing; per-stage persistence of cards and settings.
- `match-results`: recording real results, showing them as locked, conditioning simulations on them, and replaying a stage round by round.
- `swiss-stage-simulation`: Swiss pairing and Monte Carlo simulation for any Swiss stage, including per-stage series-format rules and locked results.
- `playoff-simulation`: 8-team single-elimination bracket simulation, bracket view and title odds.
- `pickem-cards`: per-stage Pick’Em cards for Swiss stages and the playoff bracket, their scoring against simulations and real results, and auto-fill.
- `model-backtest`: scoring each VRS weight against a finished stage’s results using pre-stage ratings.

### Modified Capabilities
- None (no specs exist yet; current behavior is captured by the new capabilities above).

## Impact

- `js/engine.js`: locked results in `playSwiss`/`simulateBatch`, per-stage series-format rule; new playoff engine (new file).
- `js/picks.js`: decided-pick handling, playoff card scoring and optimisation.
- `js/app.js` (1,100+ lines): split into a few classic-script files (state and routing, Pick’Em, scenario, lab, playoffs) to stay maintainable; no build step is introduced.
- `events/`: new `singapore-2026.js` with four stages replaces `singapore-2026-stage2.js`.
- `index.html`, `css/styles.css`: stage switcher, locked-match styling, replay controls, model-check panel, playoff bracket and card.
- `scripts/bundle.mjs`: must inline the new script files in order.
- `tests/`: new tests for locked results, playoff engine, playoff scoring, backtest metrics, event loading and state migration.
- Data entry: Stage 1 teams, seeds, results and pre-stage ratings (VRS Nov 2 cutoff, HLTV Nov 23) from HLTV / Liquipedia.
