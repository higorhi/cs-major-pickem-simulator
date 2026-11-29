# Proposal

## Why

The app already records the real results needed to rank each Swiss stage, but Stage 3 and playoffs currently stay unavailable until a new HTML bundle ships with hard-coded seed lists. Friends should be able to record results and continue to the next stage in the same offline file.

## What Changes

- Unlock Stage 3 when Stage 2 has a complete, valid set of settled real results. Combine the eight known direct invites in pre-event global VRS order with the top eight Stage 2 finishers in final seed order.
- Unlock playoffs when Stage 3 has a complete, valid set of settled real results. Seed all eight qualifiers by final Stage 3 order and use the existing playoff bracket layout.
- Keep an explicitly published seed list authoritative when one is bundled. Never use replay cutoffs, hypothetical picks, or projections to qualify a team.
- Separate matchup readiness from odds readiness. Show known teams and fixtures even if the documented pre-stage rating snapshot is unavailable; do not fabricate odds.
- Explain locked stages and handle corrected upstream results without silently transferring or erasing downstream work.

Not in scope: simulating across unknown stage fields, importing live scores or rankings at runtime, or adding a backend.

## Capabilities

### New Capabilities

- `stage-qualification`: Deriving and opening later Major stages from settled Swiss results, with authoritative seed overrides and independent odds readiness.

### Modified Capabilities

None. This adds a qualification source alongside the static event configuration tracked by `multi-stage-majors`.

## Impact

Affects the event loader and Singapore event data, Swiss finish ordering, stage readiness and selection, saved-data hydration, localized status text, and offline integration tests. No new service or runtime network request is required.
