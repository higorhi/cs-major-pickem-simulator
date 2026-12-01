# Design

## Context

See proposal.md for motivation and `specs/app-distribution/spec.md` for requirements. Relevant current state:

- `scripts/bundle.mjs` already inlines CSS and every `<script src>` into `dist/pickem-simulator.html`.
- Saved data lives in `localStorage` under `major-sim:*` keys. Tested in Chrome: a file opened from disk has origin `file://`; data survived a browser restart and was also visible to a renamed copy in another folder (Chrome shares one storage area for all local files). Safari and Firefox are untested; Firefox is known to scope local-file origins more narrowly.
- Team logos are hot-linked from HLTV’s image CDN. Headless browsers get Cloudflare challenges from HLTV, so fetching logos automatically at build time may fail.
- `multi-stage-majors` adds versioned saved data, migrations and shipped results; this change builds on them.

## Goals / Non-Goals

**Goals:**
- One file a non-technical friend can double-click, keep in one folder, and replace with updates.
- No network dependency at runtime.

**Non-Goals:**
- Export/import, hosting changes, auto-update checks, installers or desktop wrappers.

## Decisions

### 1. Stable file name, version shown inside the app
Release output is always `CS2-Pickem-Simulator.html`. Friends replace the file in place, which keeps the same path — the safest choice for browsers that scope local-file storage by location. The version, build date and data snapshot are shown in About (and What’s new), not in the file name.
- Alternative: versioned file names — rejected; in browsers that key storage by path, each new name would look like a fresh install.

### 2. `npm run release` wraps the bundler
Runs `npm test`, then the bundler in release mode: stamps `package.json` version and build date, computes the results-through note from event data, embeds logos, and writes to `release/`. The existing `npm run bundle` stays as the quick dev build and embeds the same Git history for GitHub Pages.

### 3. Logos cached in the repo, embedded at release
A one-time script downloads each team logo into `assets/logos/<team-key>.<ext>` (committed). Event files reference the cached file; the release bundler inlines them as data URIs. If an automated download is blocked, the logo is saved manually once; missing logos fall back to the existing monogram.
- Alternative: fetch from HLTV at every release — rejected; fragile (Cloudflare) and slow.
- Alternative: keep hot-linking — rejected; breaks offline use and depends on HLTV allowing it.

### 4. What’s new from Git history
At build time, read all commits reachable from the exact checkout’s HEAD, including commits brought in through merges. Embed each commit’s full ID, parents, commit date, subject, and optional body in newest-first history order in both bundles. Configure GitHub Pages checkout to fetch full history so publications can include earlier updates. Use HEAD’s full SHA as the build identity for update notices, with a short SHA for display. Keep the package version and build date as separate metadata.

Show each non-merge commit on one row with its subject on the left and the localized date and short SHA on the right. For non-blank bodies, make the row a collapsed native disclosure with a chevron. Keep merge nodes in the embedded graph to find new commits, and omit them from the page and notice. Preserve paragraphs, line breaks, and list markers, and wrap long lines on small screens. Render both fields as text and keep the upgrade notice focused on subjects. The page remains usable offline. No duplicate entry, version bump, tag, or translation is required to make a commit appear once a build containing it is published.

Add a permanent What’s new page to the app menu. Remember the previously seen build SHA and enough history to recognize an older build. When a newer build opens, show one dismissible notice covering commits reachable from its HEAD that were absent from the previous build, including commits brought in by skipped updates. Link to the full page. On first visit or with an unrecognized history, show the newest visible commit and link to older entries. Reloads and known rollbacks do not repeat the notice or move the marker backward. If storage is unavailable, deduplicate within the app session.

### 5. Storage check at startup
At boot the app writes and removes a test key; on failure it shows the persistent warning and skips save attempts.

## Risks / Trade-offs

- [Firefox or Safari loses data when the file is replaced] → Test both on macOS during this change; if one fails even with a stable name and location, document the limitation in the saved-data note and in the message sent to friends, and prioritise export/import as the next change.
- [Release file grows with embedded logos] → About 32 small logos; expect a few hundred KB. Acceptable for a file sent over chat.
- [Shipped results overwrite a friend’s differing entry] → Specified: friend is told which entries were replaced.

## Migration Plan

Friends receive `CS2-Pickem-Simulator.html` and keep it in one folder. Updates are sent as a new file with the same name to replace the old one. Rollback: send the previous release file; versioned saved data prevents an older build from overwriting newer data.

## Open Questions

- Whether to also produce a zip with a one-page “how to use” text, or rely on the in-app first-run note plus a chat message (can be decided at release time).
