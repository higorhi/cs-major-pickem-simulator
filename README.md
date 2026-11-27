# CS2 Major Pick’Em Simulator

Swiss-stage simulator for CS2 Majors (16-team Swiss, Bo1 / Bo3 elimination matches).

- **Scenario**: one interactive bracket. Wide arrows show how teams move between records; hover a team to trace its own path. Pin results and the rest re-pairs.
- **Simulations**: thousands of brackets and finish odds per team (3–0 … 0–3). Every run covers 0, 25, 50, 75 and 100% VRS weight on the same random numbers; a dumbbell chart shows whose qualify chance depends most on the ranking.
- **Pick’Em** (always visible on top): drag-and-drop card builder (click-to-place and keyboard also work), live odds, best-card optimisation, and a chart of each card’s odds across the five VRS weights with a paired, noise-aware leader per weight.
- Teams are shown as logo tiles with win chance and VRS / HLTV points (header button hides the points).
- **Simulations & Model page**: simulation settings (brackets, seed, VRS/HLTV scales, manual Elo adjustments) apply to everything. A separate **Head-to-head** section holds the VRS/HLTV weight slider, which drives only the matchup check, the matrix and the Scenario page (which has its own synced picker). The “?” next to the cards-across-weights chart explains each ranking’s recency and other biases.

## Run

Open `index.html` directly (no build, no server needed), or `npm start` and visit http://localhost:8080.
`npm run bundle` writes a single shareable file to `dist/pickem-simulator.html`.
`npm test` runs the engine tests (Node 18+).

## Add a new Major / stage

1. Copy `events/singapore-2026-stage2.js` to `events/<your-event>.js`.
2. Update `id`, `name`, `stage`, `ratingsAsOf`, `teams` (**in initial seed order**) and the default `cards`.
3. Add a `<script src="events/<your-event>.js"></script>` line in `index.html` before `js/app.js`.

With more than one event loaded, an event picker appears in the header. Settings and cards are saved per event in `localStorage`.

## Layout

| File | Purpose |
| --- | --- |
| `js/engine.js` | Swiss pairing and simulation (pure logic) |
| `js/model.js` | VRS / HLTV → win probabilities |
| `js/picks.js` | Pick’Em scoring and card optimisation |
| `js/app.js` | UI |
| `events/*.js` | Per-event data |
| `tests/` | Rules, model and Monte Carlo sanity tests |
