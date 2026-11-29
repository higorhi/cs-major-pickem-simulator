# Proposal

## Why

My Picks shows each card well, but comparing several friends’ cards means scanning them one at a time. When the builder is closed, the available space can answer a simple question: which teams did this group pick, and in which buckets?

## What Changes

- Add a **Pick consensus** digest to My Picks for Swiss and playoff stages: beside the cards on wide screens and below them on narrow screens. Hide it while building or editing picks.
- Rank teams by pick count in **3–0**, **Advance (3–1 or 3–2)**, and **0–3** for Swiss, and **Champion** and **To reach the final** for playoffs. Finalists include both teams picked to reach the final, including the chosen champion. Show counts, percentages, and how many cards were counted.
- Highlight the **Split pick** in Swiss when the cards split on where to place a team. Let users expand a ranked team to **see which named cards** picked it in that category.
- Use the current stage’s cards already in the app, including imported cards. Exclude incomplete cards and explain when no cards qualify. These are counts of cards, not unique people, global votes, or model odds. Keep odds comparisons, share formats, and card image export scope unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-layout`: Place the digest on My Picks without competing with the builder or changing the order of existing charts.
- `pickem-tracking`: Define which cards count, how Swiss and playoff rankings and card-name details work, and what qualifies as a divisive pick.

## Impact

Affects the My Picks panel markup and styling, the Swiss and playoff render paths, English and Brazilian Portuguese copy, and tests. Uses the existing stage/card state and import flow; no new service, dependency, or saved data format.
