# Design

## Drafts and the working bracket

Keep the existing auto-saved working bracket. A named draft stores only explicit winner pins keyed by team identity. The library is scoped to event and stage and uses its own storage key. Use **Save as new draft** on the working bracket and **Save to draft** to replace a chosen existing draft. Selecting a name loads the draft and holds the prior working bracket for the current session. Selecting the same name again restores that bracket. Editing or clearing pins keeps the named draft selected and marks it unsaved. Save to draft updates the selected draft directly. Deselecting or switching requires confirmation if the working pins differ from the selected draft. Only explicit saves update a named draft. The inline saved draft buttons load or deselect drafts. Place draft controls under What-if pins in a two-column action grid. Center the action labels. A selected draft expands horizontally to reveal rename and delete actions within the same visual pill, each with independent keyboard and pointer targets. Disable Save to draft in place while the selected draft matches the working pins. Draft management stays in the working Bracket.

## Compare

Offer **Compare drafts** in Bracket. Show all drafts automatically when there are at most three. For a larger library use named toggle buttons to choose two or three. After saving the second draft, **Save and compare** opens the comparison. Compare two or three distinct drafts at a time. Give every draft the same real snapshot and re-run the existing Swiss known-fixture traversal with each draft. Recorded results take precedence. Show superseded pins and pins on fixtures that are unavailable until earlier matches are settled. Keep those entries in the named draft.

Lead with winner choices on shared fixtures. Group draft-specific fixtures by round, then by draft in a disclosure, with the assumed winner where present. Show a score and target chance for each draft. Label incomplete scores with the number of open picks. For teams, show advancement status and qualifying chance for both sides. Use 100% and 0% for resolved outcomes and label the estimated chances of unresolved outcomes. Show the signed percentage-point change for two drafts and the spread from lowest to highest for three. Keep the selected drafts side by side on phones without a full duplicated bracket.

## Forecast

In each draft, fix the recorded results and apply the saved winners that are visible in its legal bracket. Simulate unplayed matches with the chosen blend or the equal blend sweep. Use paired per-fixture draws for both sides under the same seed and a bounded budget. Compare changes in model estimates under assumed winners. Preserve the unconditioned ticket forecast. Run in cancellable slices and reuse results across locale or presentation updates. Manual fixture and score comparisons also work when ratings are unavailable.
