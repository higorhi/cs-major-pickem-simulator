# Tasks

## 1. Swiss and playoff card tallies

- [x] 1.1 Add a pure Swiss bucket tally with contributing card indices and the split-pick ranking. Verify with focused Node tests for no complete cards, incomplete-card exclusion, identical placements on distinct cards, cross-bucket splits, ranking ties, and omission not counting as disagreement.
- [x] 1.2 Add the playoff tally with contributing card indices. Verify in `tests/playoffs.test.js` that two complete cards with the same finalists and different champions give 2 of 2 finalists and 1 of 2 champions for each team, without counting an incomplete bracket.

## 2. My Picks digest

- [x] 2.1 Add the digest beside `#cards` and wire it to both tracking render paths. Verify it appears before and after lock in ticket view, hides for build/edit even with the mobile picker closed, and leaves no empty column on unresolved stages.
- [x] 2.2 Add localized category controls, ranked rows, the empty state, and the Swiss split callout. Verify rank order, count and percentage formatting, category switching, callout omission on no split or playoffs, and translation parity with `node --test tests/i18n.test.js`. Document categories, the denominator, and imports in `README.md`.
- [x] 2.3 Add team-row disclosures for named cards and document them in `README.md`. Verify the names match the selected category, renaming updates an open list without changing counts, and keyboard focus and expansion survive normal redraws.
- [x] 2.4 Add the responsive grid without changing builder styles or chart order. Verify both stage types show the digest on the right at wide widths and below the cards at 320–430 CSS px without page overflow in either locale.

## 3. Integration checks

- [x] 3.1 Verify the digest updates after add/replace imports, edits and stage switches but stays unchanged across replay points and odds settings; verify resolved stages without ratings still have the digest, verify switching from Swiss to playoffs clears Swiss-only content and open disclosures, and the card image still captures the cards only.
- [x] 3.2 Run `npm test` and `npm run bundle`; verify the bundled digest works offline with existing cards and imports.
