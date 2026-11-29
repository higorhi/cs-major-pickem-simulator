# Tasks

## 1. Settle real Swiss fixtures and rank qualifiers

- [x] 1.1 Add a deterministic fixture-settlement path that walks actual Swiss pairings from merged bundled and saved real results and validates candidates by round, pairing and eligible winner. Verify mixed-source later rounds, bundled precedence and conflict notices, invalid winners, duplicates, impossible pairings, and that 32 of 33 fixtures cannot qualify a field.
- [x] 1.2 Rank the eight qualifiers only after all 33 fixtures settle, by record, final opponent W–L sum and initial seed. Test each sort key, including a late opponent result and an eliminated opponent, and assert that all 33 shipped Singapore Stage 1 results reproduce the eight Stage 2 qualifier keys in bundled seeds 9–16, in order.

## 2. Resolve stage fields and model readiness

- [x] 2.1 Add opt-in earlier-Swiss-stage dependencies and ordered invite keys to event validation/resolution. Test unknown or non-earlier sources, bad team keys or counts, invite/qualifier collisions, unchanged static stages, unset unconfigured stages, and valid explicit lists overriding both incomplete and conflicting derivation.
- [x] 2.2 Bundle source-attributed Singapore invite data in the confirmed November 2 pre-event global VRS order and connect Stage 3 to Stage 2 and playoffs to Stage 3. Test all 16 Stage 3 seed slots, all eight playoff seeds, and both playoff halves with null explicit lists; verify that resolving either stage records no winners.
- [x] 2.3 Coordinate format and ratings data with `multi-stage-majors` 7.1/8.6. Cite the organizer source for Stage 3's series rule and confirm playoff round lengths; verify the declared format is used in rendered fixtures. Bundle only verifiable latest pre-start VRS/HLTV editions with dates, sources and team keys; if a suitable snapshot is unavailable, verify the data omits it without substitutes. Manual seed entry is not a prerequisite.
- [x] 2.4 Split resolved field/format readiness from rating readiness in `js/events.js` and document the event data contract in `README.md`. Test that missing, incomplete and invalid/non-pre-start snapshots disable the model without invalidating fixtures, valid snapshots enable it, and the documented static example still loads.

## 3. Preserve work while applying the resolved event view

- [x] 3.1 Keep canonical cards, real results and bracket drafts keyed by team while hydrating only compatible entries. Test a reorder, a changed qualifier, incompatible playoff paths and changed round pairings; test reload, unrelated edits, the draft memory fallback and restoration of inactive entries when the former fixtures return. Verify legacy Stage 2 saves and the newer-version no-overwrite guard.
- [x] 3.2 Use one resolved event view in `js/app/core.js` for startup, navigation, badges, default selection and committed real-result edits. Verify an unopened stage unlocks after the final valid result, a correction reseeds or relocks dynamic descendants of both links, an explicit seed list stops reseeding, and neither replay, what-if pins nor projections trigger unlock or change the current route.
- [x] 3.3 Wire fixture-ready, rating-unavailable stages to manual brackets, the timeline/result drawer and factual card tracking. Gate odds, trends, comparisons, Maximize, projections and model checks, and invalidate pending work or caches on field/readiness changes. Smoke-test manual result entry without odds and switch from a model-ready stage to verify no stale probabilities appear.
- [x] 3.4 Add localized notices for blocked qualification, unavailable odds and inactive saved work; verify English and pt-BR key parity and check that the messages distinguish inactive entries from cleared or empty ones without moving focus to a different stage.

## 4. Offline integration

- [x] 4.1 Run `npm test` and `npm run bundle`, then smoke-test the bundled HTML directly from disk with network unavailable: load existing static stages, settle Stage 2 → Stage 3 → playoffs, enter results without model ratings, check the quarterfinal seeding, reload, and correct an upstream result to verify relock/recovery and preserved downstream work.

## Workflow follow-up

- Before syncing or archiving overlapping specs, coordinate the `event-structure` wording for resolved seed sources and ratings-only failures with the `multi-stage-majors` owners; do not change their tasks 7.1/8.6 as part of this change.
