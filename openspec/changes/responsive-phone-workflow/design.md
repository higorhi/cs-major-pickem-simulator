# Design

## Context

`css/styles.css` already stacks several sections, but the Swiss builder has fixed-size tiles and a pointer drag path that can compete with scrolling. The full Swiss bracket couples match layout to a flow canvas; the playoff overview is also wider than a phone. The existing timeline comparison, results panel, and persistence paths can be reused.

## Goals / Non-Goals

- Use one state and rules model for compact and wide views. Keep the current task and logical focus across rerenders and viewport changes where practical.
- Keep the desktop builder and bracket behavior. Do not introduce separate routes, persisted records, or a rendering framework.

## Decisions

### Reflow shared navigation; adapt interaction only where needed

Keep the existing markup order and page routing. Use CSS for wrapping controls, compact stage and timeline presentation, and responsive ticket and trend layouts. Use a shared, width-driven compact mode where interaction differs, not user-agent or touch-device detection. Keep four pages reachable, with horizontal scrolling contained to explicit wide regions. Tune the breakpoint against content fit in both locales rather than equating the acceptance widths with the layout breakpoint.

### Make Swiss editing slot-first in compact mode

Present a single active builder card with a card switcher. Activating a slot opens a picker scoped to that card and slot, with an explicit remove action for filled slots. Reuse existing placement, replacement, duplicate prevention, save, and undo behavior where available rather than creating a parallel editor. Offer the same operations through keyboard controls and restore focus to the originating slot or a meaningful fallback. Reflow the existing playoff buttons and retain their dependency rules. Avoid relying on desktop drag or stacking a full team pool above the card; the latter still separates source and destination. Let normal touch scrolling start over interactive tiles where drag is not used.

### Render round lists and full brackets from the same stage state

Use the existing Swiss and playoff round and matchup inputs and actions for the compact list. Label round, record group or feeding match as appropriate, and make blocker shortcuts select the relevant round and focus their target. Reuse draft actions, real-versus-projected indicators, what-if scoring, and replay guards. Do not auto-advance the round on winner selection. Keep the geometry-dependent overview in its own scroll region and refresh its flow drawing when shown. Shrinking the overview or making users pan it for routine edits would hide context and require precise gestures.

### Keep real-result entry separate from exploration

Make the existing results drawer full width in the compact layout and reuse its real-result save and correction actions. In the round list, provide a clearly labeled route to the results drawer rather than giving a team button two different meanings. Preserve the wide bracket's existing real-result shortcut. Route comparison through the existing Compare and point controls; keep selected, reached, and future moments distinguishable and do not require drag or hover.

## Risks / Trade-offs

- [Two bracket presentations drift] → Share matchup inputs, actions, persistence, and guards; verify both views against the same draft and viewing moment.
- [A resize or simulation update steals focus or resets work] → Keep view-only selections separate from persisted state, key focus by logical control, and test resizing and async updates mid-flow.
- [Small screens, translated labels, or the on-screen keyboard obscure controls] → Test both locales, keep touch targets comfortably sized, and check picker, drawer and modal dismissal on phones.
- [Storage is unavailable in a browser context] → Reuse the existing persistence and failure behavior; verify reload with storage available and do not imply cross-device sync or support for opening downloaded HTML on a phone.

## Migration Plan

No storage or URL migration. Ship with the existing app bundle. Existing cards, results, drafts and links remain valid.
