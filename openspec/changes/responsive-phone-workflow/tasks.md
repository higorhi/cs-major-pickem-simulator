# Tasks

## 1. Compact navigation and tracking

- [x] 1.1 Reflow the header, stage switcher, timeline, and page tabs; verify My picks is the default, all four pages are reachable, and resize preserves the current view without page-wide overflow at 320 and 430 CSS px in both locales.
- [x] 1.2 Adapt timeline comparison for compact use; verify tap and keyboard selection of reached endpoints, unavailable future points, and Back to live without drag.
- [x] 1.3 Reflow tracking tickets and make available trend values accessible by tap and focus; verify headline, progress, delta, and picks remain readable in both locales for Swiss and playoff cards.

## 2. Touch-first card editing

- [x] 2.1 Add the compact active-card switcher and slot-first Swiss picker using existing placement and save actions; verify fill, replace, remove, duplicate handling, keyboard focus return, scroll over controls, and reload persistence without changes to other cards.
- [x] 2.2 Reflow the playoff builder using its existing pick actions; verify changing or clearing a pick updates dependent picks and that edits survive reload.
- [x] 2.3 Verify compact Edit picks and Done editing respect existing lock behavior and desktop drag-and-drop and keyboard placement still work.

## 3. Bracket and real results

- [x] 3.1 Add the compact Swiss and playoff round lists and the full-bracket overview switch; verify round grouping, blocker navigation, and overview scrolling confined to the bracket region.
- [x] 3.2 Connect the round lists to existing draft and scoring actions; verify picks, Clear and Undo, score parity, read-only replay, reload restoration without persisted projection preview, and no changes to real progress from a what-if action.
- [x] 3.3 Adapt the results drawer and clearly label its entry action; verify recording a real winner, reaching a new timeline point when its round completes, correcting an earlier result, and keeping official matches read-only.

## 4. Integration verification

- [ ] 4.1 On iOS Safari and Android Chrome, exercise the complete flow at representative widths from 320 through 430 CSS px in English and Brazilian Portuguese: build a card, try a what-if, reload and recover both, then record a real result and observe My picks update. Verify no mandatory drag, zoom, or horizontal page scroll and no reset when rotating mid-flow.
- [x] 4.2 Run `npm test` and `npm run bundle`; smoke-test the bundled UI and a wide desktop view to verify routing, card editing, timeline comparison, and bracket interactions still work.
