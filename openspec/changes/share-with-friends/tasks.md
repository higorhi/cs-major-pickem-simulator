# Tasks

## 1. Offline logos

- [x] 1.1 Add a script that downloads every team logo into `assets/logos/<team-key>.<ext>` (manual fallback for blocked downloads) and point event data at the cached files; verify every team in Singapore has a cached logo or a deliberate monogram fallback
- [ ] 1.2 Make the bundler inline cached logos as data URIs in release mode; verify the release file shows all logos with the network disabled (Playwright with offline context)

## 2. Release build

- [ ] 2.1 Add `npm run release` (tests first, then bundle in release mode to `release/CS2-Pickem-Simulator.html`, stamping version and build date); verify a failing test blocks the release and a passing run writes the file
- [ ] 2.2 Add `CHANGELOG.md` and embed the current version’s notes; verify the embedded text matches the changelog section for the current version
- [ ] 2.3 Add `release/` to `.gitignore` and document the release steps in the README; verify `git status` stays clean after a release

## 3. In-app version, guidance and warnings

- [ ] 3.1 Show version, build date, per-stage rating dates and results-through notes in About; verify in the browser on the release file
- [ ] 3.2 Show What’s new once per new version (last-seen version stored); verify with Playwright that it appears on first open of a new version and not after dismissal or reload
- [ ] 3.3 Show the first-run saved-data note once per browser; verify with Playwright on a fresh profile
- [ ] 3.4 Detect unavailable storage at startup and show the persistent warning; verify with a test that stubs `localStorage` to throw

## 4. Update continuity

- [ ] 4.1 Verify in Chrome (Playwright persistent profile) that cards and results survive a restart and replacing the file in place with a newer release, and that data is upgraded to the new version
- [ ] 4.2 Verify the same manually in Safari and Firefox on macOS; record results in design.md and, if a browser loses data, add the limitation to the saved-data note
- [ ] 4.3 Verify shipped results in a newer release replace a friend’s differing entries with a notice listing them (Playwright: enter a different result, then open a build that ships the real one)

## Workflow follow-up

- Apply after `multi-stage-majors` groups 1–4 (versioned saved data and shipped results).
- Send the first release to friends with a two-line note: keep the file in one folder; replace it with updates.
