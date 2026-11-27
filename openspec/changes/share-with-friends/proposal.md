# Proposal

## Why

The simulator will be sent to friends who run it on their own machines, fill in their Pick’Em cards and come back day after day as the Major progresses. Today the bundled file works, but nothing tells them which version they have, it needs the internet for team logos, updates are ad hoc, and nothing explains where their picks are saved or what could wipe them.

## What Changes

- A **release build** (`npm run release`) that runs the tests and produces one self-contained HTML file with a stable name, ready to send.
- The file shows its **version, build date and data snapshot** (e.g. “results through Stage 2, round 3”) and a short **What’s new** note for the current version.
- **Team logos are embedded** in the release file so it works fully offline and does not depend on HLTV’s image server.
- **Updates keep saved picks**: a friend replaces the old file with the new one and their cards, results and settings are still there (relies on the versioned saved data from `multi-stage-majors`), verified in Chrome, Safari and Firefox.
- **Saved-data guidance in the app**: a first-run note explaining that picks are saved in this browser on this computer, and a warning when the browser cannot save (e.g. private windows).
- **Results ship with each build**: real results known when the build is made are included, so friends do not have to enter them by hand (uses shipped results from `multi-stage-majors`).
- Out of scope: hosting the simulator online, automatic update checks. (Exporting and importing cards was added in `ux-redesign`.)

## Capabilities

### New Capabilities
- `app-distribution`: how the simulator is packaged, versioned, updated and run offline on friends’ machines, and how it communicates where data is saved.

### Modified Capabilities
- None.

## Impact

- `scripts/bundle.mjs` gains a release mode (version stamp, embedded logos, stable output name); new `npm run release` script in `package.json`.
- `index.html` / UI: version label, What’s new, first-run saved-data note, storage-unavailable warning.
- `events/*.js`: logos fetched at release time and embedded; shipped results updated per release.
- New `CHANGELOG.md` feeding the What’s new note.
- Depends on `multi-stage-majors` (versioned saved data and shipped results); should be applied after its groups 1–4.
