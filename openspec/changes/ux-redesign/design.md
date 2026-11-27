# Design

## Context

See proposal.md for the problem and the specs for behavior. The approved look and flow are in `prototypes/ux-redesign.html` (static, example data). Relevant current state:

- `state.replay` (null = latest, otherwise the last real round shown) already filters real results for every simulation and view through `activeResults()`. The timeline’s viewing point is this value with a new control.
- Pages today are two `main > .tab` sections; the Pick’Em panel sits above both and fills the first screen. Lab content is one long page.
- Every simulation run already covers five VRS weights on the same random numbers; `runMany` is keyed by `sweepKey()` and cancellable through a token.
- Real-result entry, replay and what-if pins all live in the Scenario toolbar (`renderScenarioToolbar`).

## Goals / Non-Goals

**Goals:**
- A player can answer “how is (or was) my card doing at moment X” in one click on the timeline from any page.
- Card building and Maximize can never use results from the stage they predict.
- Same features, fewer visible controls; the bundle still works from disk and offline.

**Non-Goals:**
- Mobile-first layout (desktop and laptop widths first; narrow screens stack).
- New simulation models or Pick’Em rules.

## Decisions

### 1. The viewing point is the existing replay state
Timeline points map to `state.replay`: Picks lock = 0, After round r = r, Final = null when the stage is finished (latest otherwise). Selecting a point sets `state.replay` and re-runs exactly what Replay does today, so no simulation code changes. The Replay buttons and the Scenario toolbar’s results note move into the timeline.

### 2. One cached run per moment
Every run is keyed by the settings (scales, adjustments, bracket count, seed) plus exactly which real results it fixes. Runs live in a small cache (8 entries) and runs already in flight are shared, so each timeline point is simulated once at the chosen bracket count:
- the **viewing point** reads its run from the cache (instant when already computed);
- **Picks lock** is the run with no results; Maximize always uses it, at every viewing point;
- the **trend** fills the cache for every reached point in the background and draws each point from the same run the headline uses there, so the line only changes when results or settings change.
- Each run plays the whole stage with the real results of earlier rounds locked, so only later rounds are random. Conditioning one start-of-stage run on real results by picking matching brackets is not possible: a random bracket reproduces all 16 results of rounds 1–2 about once in 65,000.
- Superseded by this (found in use): separate viewing (50k) and trend (20k) runs made the trend wobble by sampling noise whenever the viewing point moved, and every click re-simulated.

### 3. Lock and modes are derived, edit is UI state
`locked = results.size > 0 || today > startDate`. Mode = build when not locked or viewing Picks lock; tracking otherwise. “Edit picks” sets a per-stage UI flag (not persisted). The builder in edit mode after the lock shows a fixed note.

### 4. Pages are re-parented sections, not rewrites
The four pages are `main > .tab` sections (`tab-picks`, `tab-bracket`, `tab-odds`, `tab-model`). Existing panels keep their element ids and render functions and move into the right section: cards and the ranking chart into My picks; the bracket into Bracket; finish table, insights, sensitivity and model check into Odds; settings, adjustments, ratings, head-to-head and about into Model lab. Code changes are limited to visibility and the new components.

### 5. Results panel is a drawer built from the settled pairing
`js/app/results.js` lists the open round’s matches from a deterministic bracket run with all real results fixed (`settleFixed` / `settleBracket` already give the open round). Earlier rounds are listed collapsed for corrections. Clicking a team calls the existing `setRealResult`, so cascade removal and notices are unchanged.

### 6. Glass theme with a pre-darkened fixed backdrop
A fixed `body::before` holds the background image with a CSS blur and darkening (rendered once by the compositor); panels use `backdrop-filter: blur() saturate()` with a light inner edge. `@supports not (backdrop-filter: blur(1px))` falls back to opaque panels. Colours keep the current tokens plus a CS2 orange accent for primary actions. The bundler embeds `assets/brand/*` as data URIs (same mechanism as team logos).
- Alternative: WebGL “liquid glass” libraries — rejected (React-only or heavy, and the app has no build step).

### 7. Liquid glass and motion (added at apply time)
- **Refraction:** an inline SVG filter (`feTurbulence` + `feDisplacementMap` with a soft edge mask) applied as `backdrop-filter: url(#liquid) blur() saturate()` on the header, stage zone and page tabs. Only Chromium supports SVG filters in `backdrop-filter`, so the class is added after feature detection; other browsers keep plain glass.
- **Motion:** easing tokens `--ease-out-log: cubic-bezier(.16, 1, .3, 1)` (fast start, logarithmic settle) for entering and expanding, `--ease-in-log: cubic-bezier(.7, 0, .84, 0)` for leaving and collapsing; durations 180–420 ms by distance. Expand / collapse animate measured height (a small helper, since `height: auto` cannot be transitioned in every browser), pages cross-fade with a short rise, the timeline marker glides, headline chances count up. Everything is disabled under `prefers-reduced-motion: reduce`.

### 8. Ranking trust becomes a header chip
The existing “Odds from” select moves into a header chip with a small menu; Model lab shows the same control with its explanation.

## Risks / Trade-offs

- [Trend runs make the laptop busy] → Low bracket counts, background queue with yielding, cancel on change; trend points show as pending meanwhile.
- [Large blurred areas are slow on weak GPUs] → One fixed blurred layer, blur radius capped on panels, fallback via `@supports`; check scroll smoothness in Chrome and Safari.
- [Moving panels breaks a selector] → Element ids stay the same; the Playwright journey tests cover every page.
- [Friends’ old bookmarks] → Old page names map to new ones.

## Migration Plan

UI only. Saved data is unchanged. Old URLs (`scenario`, `lab`) are rewritten. Rollback: revert the change; data stays compatible.
