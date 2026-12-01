# Tasks

## 1. Offline logos

- [x] 1.1 Add a script that downloads every team logo into `assets/logos/<team-key>.<ext>` (manual fallback for blocked downloads) and point event data at the cached files; verify every team in Singapore has a cached logo or a deliberate monogram fallback
- [ ] 1.2 Make the bundler inline cached logos as data URIs in release mode; verify the release file shows all logos with the network disabled (Playwright with offline context)

## 2. Release build

- [ ] 2.1 Add `npm run release` (tests first, then bundle in release mode to `release/CS2-Pickem-Simulator.html`, stamping version and build date); verify a failing test blocks the release and a passing run writes the file
- [x] 2.2 Generate What’s new from the exact build commit’s Git history for hosted and offline bundles. Fetch full history in GitHub Pages CI and verify that new commit subjects and optional bodies appear automatically, including through merges.
- [ ] 2.3 Add `release/` to `.gitignore` and document the release steps in the README; verify `git status` stays clean after a release

## 3. In-app version, guidance and warnings

- [ ] 3.1 Show version, build date, per-stage rating dates and results-through notes in About; verify in the browser on the release file
- [x] 3.2 Add the permanent What’s new page and menu entry. Show subjects as titles and expandable commit bodies where present. Show a dismissible notice once per newer build covering commits since the browser’s last recorded build SHA. Verify first use, skipped releases, dismissal, reload, rollback and offline access.
- [ ] 3.3 Show the first-run saved-data note once per browser; verify with Playwright on a fresh profile
- [ ] 3.4 Detect unavailable storage at startup and show the persistent warning; verify with a test that stubs `localStorage` to throw

## 4. Update continuity

- [ ] 4.1 Verify in Chrome (Playwright persistent profile) that cards and results survive a restart and replacing the file in place with a newer release, and that data is upgraded to the new version
- [ ] 4.2 Verify the same manually in Safari and Firefox on macOS; record results in design.md and, if a browser loses data, add the limitation to the saved-data note
- [ ] 4.3 Verify shipped results in a newer release replace a friend’s differing entries with a notice listing them (Playwright: enter a different result, then open a build that ships the real one)

## Workflow follow-up

- Apply after `multi-stage-majors` groups 1–4 (versioned saved data and shipped results).
- Send the first release to friends with a two-line note: keep the file in one folder; replace it with updates.
