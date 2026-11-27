# Proposal

## Why

The simulator has the features a Pick’Em player needs, but they are laid out the way they were built, not the way a player uses them. A player builds picks before a stage locks and then follows them as results come in. Today that second part is hard: answering “how was my card doing after round 4?” takes five steps and a ~1,150 px scroll to a Replay control buried in the bracket toolbar. Building a card on a finished stage shows 100% / 0% odds and Maximize produces a hindsight card. The page tabs sit above the stage switcher, so the hierarchy reads backwards. The app is about to be shared with friends, so the flow has to be obvious.

## What Changes

- **Stage, then timeline, then pages.** The stage switcher moves to the top; under it, a **stage timeline** (Picks lock → after each round → Final) shows how far the real stage has gone and which point is being viewed. It replaces the Replay buttons and drives every page.
- **Four pages under each stage:** **My picks** (default), **Bracket**, **Odds**, **Model lab**. The page tabs sit below the stage and timeline.
- **Cards read like tickets:** one headline chance of reaching the target at the viewing point, a trend line from picks lock to the latest round, and each pick marked right / wrong / open. The what-if bracket score moves to the Bracket page.
- **The game’s lock rule is respected.** At “Picks lock” cards are built and maximized with start-of-stage odds; after the lock they show in a tracking view with an “Edit picks” button and a note that in-game picks are locked. Maximize always uses start-of-stage odds.
- **Real results are entered from the timeline** (“Enter round N results”), in a short match list; clicking winners in the bracket stays as a shortcut.
- **Expert controls move out of the way:** Upsets, ranking trust, bracket count, seed, adjustments, raw scales, head-to-head and the ranking-bias explainer live in Model lab; long help text becomes “?” tips; the ranking chart collapses to a one-line verdict.
- **New look:** the CS2 logo (public domain) in a glass header, a heavily blurred generated backdrop with a CS2 orange/blue glow, and “liquid glass” panels (CSS backdrop blur, bright edges); everything embedded in the single-file bundle.
- **BREAKING** (UI only): page names and the URL page segment change (`scenario` → `bracket`, `lab` → `model`, new `picks` and `odds`); old links keep working.
- Out of scope: new simulation features, mobile-specific layout, export/import.

## Capabilities

### New Capabilities
- `stage-timeline`: the timeline of real progress within a stage, the viewing point that drives all pages, and entering real results from it.
- `pickem-tracking`: how cards behave before and after picks lock: building, Maximize with start-of-stage odds, the tracking view, the trend over time and pick status.
- `app-layout`: page structure (stage → timeline → My picks / Bracket / Odds / Model lab), what lives where, URLs, help tips and the visual theme.

### Modified Capabilities
- None in `openspec/specs/` (the multi-stage capabilities are not archived yet). Where this change alters behavior specified in the in-flight `multi-stage-majors` change (replay control, page tabs, Scenario toolbar, real-results toggle), the new specs here take precedence; see design.md.

## Impact

- `index.html`, `css/styles.css`: new header, stage zone with timeline, four pages, results drawer, glass theme.
- `js/app/core.js`: viewing point replaces the replay state; routing for four pages; trend simulations scheduler.
- `js/app/pickem.js`, `js/app/pickem-playoffs.js`: ticket layout, tracking vs edit mode, Maximize on start-of-stage data, trend line.
- `js/app/scenario-swiss.js`, `js/app/scenario-playoffs.js`: bracket page without the results/replay controls; pins and cards’ what-if score.
- `js/app/lab.js`, `js/app/backtest.js`: split between Odds and Model lab pages.
- New assets: `assets/brand/cs2-logo.svg` (Wikimedia Commons, public domain), `assets/brand/background.png` (generated); `scripts/bundle.mjs` embeds them.
- Prototype for review: `prototypes/ux-redesign.html` (static, example data).
- Depends on `multi-stage-majors` groups 1–8 (stages, results, replay logic, playoffs); replaces its navigation task.
