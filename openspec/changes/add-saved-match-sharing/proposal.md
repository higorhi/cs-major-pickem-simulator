# Proposal

## Why

Friends who open the simulator on a fresh browser have no way to catch up on locally recorded match results without re-entering them or waiting for a new build. A single results file lets them update the Major across every stage and track their own Pick’Em cards against those results.

## What Changes

- Add separate **Export match results** and **Import match results** actions for the selected Major. Export one offline JSON file with all locally saved real results across Swiss stages and playoffs, including partial rounds and saved results outside the current stage or replay point.
- Preview the import before applying it. Merge by fixture: retain local results missing from the file, use the imported winner for a conflicting local result, and leave shipped official outcomes authoritative.
- Refresh stage qualification, timeline progress, card tracking and available probabilities using the merged results and the recipient's own cards and settings. Explain when results are held because they do not currently fit the resolved fixtures.
- Keep card sharing unchanged. Sharing computed odds, transferring other settings and automatic synchronization are out of scope.

## Capabilities

### New Capabilities

- `match-result-sharing`: Portable, event-scoped exchange of locally saved real match results and reconciliation with the recipient's saved and official results.

### Modified Capabilities

None. Existing timeline, qualification and Pick’Em tracking rules consume the imported results without changing their behavior for manually entered or shipped results.

## Impact

- `js/storage.js` and `js/app/core.js`: result-file validation, keyed merge, stage save integration and refresh through event resolution.
- App shell and sharing controls, English and Brazilian Portuguese strings, offline bundle and README guidance.
- Storage and qualification tests, plus browser verification of the import-to-tracking workflow.
