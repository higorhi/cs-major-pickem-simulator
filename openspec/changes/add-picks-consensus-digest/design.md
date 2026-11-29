# Design

## Context

`js/app/core.js` installs the current stage’s normalized cards into `state.cards` and distinguishes a resolved field (`simulatable`) from available odds (`modelReady`). `js/app/pickem.js` renders build, edit, and tracking modes; on compact screens the picker can close while the builder remains active. Tracking tickets already respond to the width of their own card container. See `proposal.md` for motivation.

## Goals / Non-Goals

**Goals:** Derive the digest from the same cards as the tickets, without another persistence or simulation path. Keep the cards first in reading order and preserve their responsive layout.

**Non-Goals:** A separate page or URL state, historical versions of submitted cards, per-person identity, or changes to how cards are stored, shared, or scored.

## Decisions

1. **Tally the active cards, not saved records or predictions.** Use pure tally helpers alongside card logic in `js/picks.js` and `js/playoffs.js`, with the existing card validity checks. Swiss uses the three normalized `slots`; playoff semifinal winners (`picks[4]` and `picks[5]`) populate Finalist and the final winner (`picks[6]`) populates Champion. Keep the complete-card denominator and per-category, per-team contributing card indices so counts and the name disclosures cannot drift. Render names from the current cards rather than treating names as IDs. Counting partial cards or deriving finalists from actual results would misrepresent the submitted brackets.
2. **Use the existing mode and render pipeline.** Place the digest after `#cards` in `.pickem-grid` in `index.html`; have both branches of `renderPickem` update the shared digest once their cards are current. Gate visibility on ticket mode, not stage lock, odds readiness, or whether a compact picker happens to be open. Unresolved stages already suppress the panel. Use existing redraws, including rename, import, edit, stage change, and localization; do not persist digest state or request odds.
3. **Use a segmented list with inline disclosures.** Default to 3–0 for Swiss and Champion for playoffs. Use labeled native buttons with pressed states; keep selected category and expanded rows transient, scoped to the current event, stage, and category. Use keyboard- and touch-operable inline disclosures rather than hover tooltips or a dialog. Preserve focus and expansion across redraws while the row still exists, and update card names as text. Show team names and localized counts and percentages; any bars are decorative. Use localized alphabetical ordering for ties.
4. **Pick one Swiss split worth highlighting.** Compare each team’s second-highest positive bucket count, then total selections, then name. A substantial second choice earns the callout before an isolated outlier, while omitting a team is not a placement. Use the same tally as the rankings and show its nonzero counts; omit the callout when there is no split. Do not apply this rule to playoffs, where a champion pick is also a finalist pick by definition.
5. **Make room without changing the builder.** Use two columns only in tracking when the panel can fit both; account for the playoff panel’s existing fit-content width rule so it can widen for the digest without changing builder layout. Let existing ticket wrapping handle the card column and stack the digest below it when space is tight. Leave history and ranking sections outside the grid. `js/app/picks-image.js` snapshots `#cards`, so a sibling digest stays out of the export.

## Risks / Trade-offs

- Small card pools can make percentages look more representative than they are → show the numerator and denominator alongside every percentage; say that the digest summarizes only the complete cards present.
- Playoff categories overlap, unlike Swiss buckets → explain that Finalist includes the selected winner and verify both finalists count even when cards disagree on the champion.
- A wide two-column grid could squeeze ticket content or localized text → verify the transition width with long team names and both locales, and stack before either column becomes cramped.

## Migration Plan

No data migration or deployment order is needed. Reverting the UI and tally changes leaves existing cards and share codes intact.
