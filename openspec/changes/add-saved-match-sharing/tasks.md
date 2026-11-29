# Tasks

## 1. Results file and merge planning

- [x] 1.1 Add the versioned results-only JSON serializer and parser in `js/storage.js`; cover Swiss and playoff round trips, invalid/duplicate rows, unsupported versions, cards files, and wrong Majors in `tests/storage.test.js`.
- [x] 1.2 Build a read-only, event-wide fixture merge plan on top of `resolveEvent`; test reversed team order, repeated imports, official precedence, downstream qualification, and inactive rows (including keys absent from the current field or build) in the storage and qualification tests.

## 2. Persistence and UI

- [x] 2.1 Wire export and confirmed import to the canonical stage-save cache and stage reload in `js/app/core.js`; verify result-only writes, preservation of cards/settings/drafts, current page and stage, and accurate reporting for session-only or newer-format-protected saves.
- [x] 2.2 Add the separate offline results-share controls and preview flow in `index.html` and the app scripts; verify a preview can be canceled without side effects, an empty export explains why, and the actions work from a stage without a field.
- [x] 2.3 Localize and document the workflow in `js/i18n/` and `README.md`; verify string parity with `tests/i18n.test.js` and that the guide distinguishes results sharing from card sharing and explains conflict precedence.

## 3. End-to-end verification

- [x] 3.1 Run `npm test` and `npm run bundle`, then use the bundled HTML offline in two separate browser profiles to export from a historical view and import into a fresh profile. Check all affected stages, partial-round progress, refreshed pick statuses and probabilities, and persistence after reload.
- [x] 3.2 In a recipient profile with existing cards and results, import a conflicting file and verify that only matching local winners are replaced, official results remain authoritative, and stale pairings go inactive. Verify the controls and dialog remain usable on a phone-sized viewport and existing card sharing still works.
