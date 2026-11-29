# Tasks

## 1. Comparison data and decision rounds

- [x] 1.1 Add a comparison model for preceding-point defaults, explicit chronological endpoints, Picks lock, and completed snapshots versus partial live results; unit-test jumps, reversed endpoints, no baseline at lock, and live cutoffs.
- [x] 1.2 Derive each Swiss and playoff pick's first deciding round from real results with the existing scoring rules; test first-win/first-loss misses, advancement and elimination, playoff early misses and hits, and hidden future results on replay.
- [x] 1.3 Read both endpoint forecasts through the existing simulation cache, keyed to the selected results and odds settings; test pending and stale delivery, rapid changes, and comparison under different targets or odds views.

## 2. Stable tracking tickets

- [x] 2.1 Split tracking-ticket mounting from updates in both formats; verify ticket and pick element identity, focus and scroll preservation, and that builder/edit interactions still work.
- [x] 2.2 Patch the headline, percentage-point delta, progress, open chances, and trend marker; test cached and pending transitions, cancellation of superseded animation, and reduced motion.
- [x] 2.3 Show accessible decision-round markers and briefly emphasize only decisions in the interval; verify rewind, unchanged markers, no reliance on color alone, and both locales via the localization tests.

## 3. Timeline interaction

- [x] 3.1 Add the Compare and Clear comparison controls and patch point selection in place; test keyboard and touch selection, cancellation, ordinary click behavior, and stage/event reset without changing saved data.
- [x] 3.2 Add the pointer drag shortcut with a range preview and single valid commit on release; test no rendering during the preview, reversed drag, invalid endpoints, pointer cancellation, and normal touch scrolling.
- [x] 3.3 Document the default versus explicit comparison in My picks guidance; verify examples for both formats and English and Brazilian Portuguese UI strings.

## 4. Integration verification

- [x] 4.1 Run `npm test` and `npm run bundle`; browser-smoke Swiss and seeded playoffs with cached and uncached odds, rapid navigation, reduced motion, and a partial live round. Verify the bundled file runs offline and other tabs retain their ordinary viewing-point behavior.
