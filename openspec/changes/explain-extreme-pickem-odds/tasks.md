# Tasks

## 1. Swiss completion search and proof

- [x] 1.1 Expose or share the Swiss fixture, series, progression and finish operations needed by a pure resumable completion iterator. In engine tests, replay enumerated traces through the existing scenario engine and verify round fixtures, fixed winners, series lengths and finish codes, including an incomplete real round.
- [x] 1.2 Score each leaf with the existing card scorer and return at most one witness per requested direction, coverage state, and proved one- or two-match clinch/bust conditions. Verify one Bracket traversal can produce both examples with independent direction statuses. Test single-match preference, a minimal joint pair, longer conditions not being presented, and the sound progress-bound shortcut. Test a deterministic rare hit, exhausted and bounded no-witness states, and a bounded witness that carries no proof from traversal alone.
- [x] 1.3 Freeze the supplied Singapore 2026 Stage 2 fixture from `design.md` in the test suite. Check 512 complete paths and 19 misses, each with four correct and NIP beating NAVI in R4; check that a NAVI win guarantees the target but a NIP win does not guarantee a miss. Independently replay both Eternal Fire–Astralis variants of the supplied witness and verify the four scoring picks and The MongolZ category mismatch.

## 2. Ticket eligibility and request lifecycle

- [x] 2.1 Gate the Swiss tracking ticket action on unrounded odds above 80% or below 20% plus a proved one- or two-match outcome. Verify strict boundaries, a 1.2% ticket with a bust proof, and no shortcut without that evidence.
- [x] 2.2 Snapshot destination inputs and check visible tickets in cancellable background slices. Verify Live partial results, replay including Picks lock, comparison with different baseline and destination forecasts, and cancellation when the viewing point changes mid-check.

## 3. Accessible and localized explanation

- [x] 3.1 Add localized Hit and Miss panels to the ticket and Bracket. Verify each proof and example appears on the correct side, the selected Bracket example lists its hypothetical winners, and the rounded-endpoint caveat and in-place language switching still work.
- [x] 3.2 Verify native keyboard activation, expansion state, polite status, focus preservation and return on close; check wrapping and touch at phone widths and that Pick consensus is unchanged.

## 4. Shared Swiss hypothesis view and Bracket preview

- [x] 4.1 Add a card selector, focused badges and scenario score without filtering fixtures or changing draft behavior. Add **Explore outcomes** with proof-first summaries and hit/miss example availability using real results regardless of odds or forecast availability. Verify direct Bracket entry, a 50% card with a single proved result, both examples in one request, a joint pair, and an inconclusive direction, including identical results across different drafts of the same snapshot.
- [x] 4.2 Add the isolated read-only preview, switching between available examples, and **Back to draft**, keeping the original point, card, draft, pins, projections and undo state. Verify Live and replay, fixed versus hypothetical winners, regenerated fixture traces, phone round lists, keyboard entry/exit focus, localized labels, and dismissal on context changes.
- [x] 4.3 Connect **Show example on Bracket** and **View ticket summary** to the same completed hypothesis, without rerunning the search. Verify both entry directions, preserving the selected example and focus on handoff, and contextual summary access for a 50% ticket without adding a shortcut.

- [x] 4.4 Expose every proved minimal short guarantee and the complete intersection of hypothetical results for exhaustive searches. Verify the Singapore alternatives and shared requirement in both tabs, a rare hit with several shared results, and suppression of shared results under a search limit.

## 5. Integration verification

- [x] 5.1 Run `npm test` and smoke-test the supported app build. Open the Singapore miss from My Picks, inspect it in Bracket, return to the same ticket, then start a separate hypothesis directly from Bracket and exit to a draft with saved pins. Verify the forecast, real results, saved picks, target, timeline selection, and persisted draft are unchanged and input remains responsive.
