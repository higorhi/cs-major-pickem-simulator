# Design

## Context

See `proposal.md` for motivation. In `events/singapore-2026.js`, Stage 1 and Stage 2 have explicit seeds; Stage 3 and playoffs have `seeds: null`. Stage 3's current `deciders-bo3` value is marked for verification, not evidence of the organizer's format. `js/events.js` currently requires ratings whenever explicit seeds exist; `js/app/core.js` uses stage views for status, routing and hydration, but its non-simulatable branch also skips the fixture and card setup. Existing real-result and pairing machinery lives in `js/engine.js`, `js/playoffs.js`, `js/app/results.js` and `js/storage.js`.

The [Valve Major supplemental rulebook, Stage Seeding](https://github.com/ValveSoftware/counter-strike_rules_and_regs/blob/main/major-supplemental-rulebook.md#stage-seeding) is the seeding authority. The shipped Stage 1 fixture provides an independent check: its 33 results reproduce the Stage 2 qualifier order `flyquest`, `nip`, `liquid`, `eternal-fire`, `parivision`, `imperial`, `lynn-vision`, `100-thieves` (bundled seeds 9–16).

## Goals / Non-Goals

**Goals:** Reuse the existing pairing and bracket rules, expose one consistent resolved event view to routes and stage badges, and keep persisted identity separate from transient engine indexes.

**Non-Goals:** Change the Stage 1 or Stage 2 seed sources, infer qualification for unconfigured events, run speculative cross-stage standings or simulations, or use qualification to write results or advance the current route automatically.

## Decisions

### Resolve an explicit per-stage seed source in event order

Extend event data with an opt-in dependency on an earlier Swiss stage and, for the Singapore Stage 3 case, an ordered direct-invite list. Validate references, known team keys, counts and uniqueness; validate the final combined field too, so an overlap blocks resolution with a diagnostic rather than inventing a replacement. Bundle the eight confirmed invite keys in the verified November 2, 2026 pre-event global VRS order and record the snapshot and invite provenance. That list is seed data, not a model rating snapshot. A valid explicit list overrides derivation; a malformed explicit list is a data error, not permission to fall back. Stages without either seed source remain unset. Opt-in data avoids hard-coding behavior by event ID or assuming all future events share Singapore's format.

At startup, navigation and committed real-result changes, resolve the event in stage order, including stages not currently open, using the existing store and its in-memory fallback where needed. Use the same resolved views and settled results for stage status, default routing, explicit routes and rendering. A correction can propagate through both dynamic links; an authoritative field stops seed propagation through that stage. Keep the current route selected on recompute and show the new readiness state. Do not persist computed seed lists or drive derivation from replay-specific state.

### Settle actual fixtures and rank only after completion

For each resolved field, validate result shape, round, team membership and winner before converting to engine indexes. Walk known fixtures in order using settled winners only; accept at most one winner per round and unordered team pair, prefer valid bundled entries for that fixture, and report conflicts and rejected entries. Validate bundled and saved data against the same path: a bundled later-round fixture can become valid only once earlier fixtures are settled using both sources. Refactor or reuse the Swiss round pairing walk, not a projected full run: the current `settleFixed` uses a filled trace and counts reachable rounds, and `resultsFromKeys` alone verifies membership but not that the winner played. Preserve the existing playoff feeder rules for validating playoff results. Avoid counting raw entries or hypothetical placeholders.

Build final records and histories from the exact settled Swiss trace (five rounds with 8/8/8/6/3 fixtures). When it completes with 33 distinct valid fixtures and eight three-win qualifiers, compute Buchholz once per team from every played opponent's final record, then sort advancing teams by ascending losses, descending Buchholz and ascending initial seed. Reuse the Buchholz formula from `swissRoundPairs` without using its in-progress scores or changing simulation finish buckets. Feed Stage 3 and playoff results through current fixture engines after seeding; reuse the playoff half mapping rather than introducing another bracket definition. This is deterministic and adds no Monte Carlo work for qualification.

### Separate field, format and model readiness

Represent an unresolved or invalid field separately from a fixture-ready field. A declared, source-verified series rule is needed for the Singapore data; do not treat the current placeholder or an engine default as organizer confirmation. Reuse deterministic/manual pairing and bracket paths independently of model odds. When a field is resolved but snapshots are absent or unusable, keep the teams, bracket, timeline, manual result entry, and factual pick tracking usable; do not show probabilities from a neutral pairing implementation. Gate model creation, simulations, odds/trends/comparisons, projections, Maximize and model checks on rating readiness. Clear stale model results and cancel or invalidate pending work on field or rating readiness changes; keep normal features for stages with valid data. Report the source-stage dependency or rating problem in both supported locales.

Require documented latest pre-first-match VRS and HLTV snapshots, keyed by team and covering the resolved field with finite values. Retain the existing strict pre-start cutoff for date-only snapshots. Missing or unusable ratings should diagnose the odds limitation, not prevent fixture use. Do not use the invite snapshot, other-stage ratings, post-start editions or invented defaults as substitutes; if a verified edition does not cover the whole resolved field, leave odds unavailable. Avoid runtime network dependencies.

### Keep canonical saved work separate from the active projection

`js/storage.js` already stores stage cards, real results and drafts by team key, but its index conversions can drop unknown teams or turn picks into empty slots. `loadStage` currently follows these conversions with settlement, pin reconciliation and a save. Do not round-trip an active projection back as a full replacement when the field changes. Keep inactive entries in the authoritative team-key records (including through unrelated edits, relock, reload and the in-memory draft fallback). Reproject compatible entries on each resolution. Swiss card slots stay assigned to the same teams; playoff picks additionally need the same slot and reachable bracket path. Real results and pins need the same round, unordered team pair and eligible winner; results are validated against real fixtures, pins only against applicable manual brackets. Surface inactive picks and matchup entries separately from empty slots and never move them to new opponents or bracket slots by seed index. Let deliberate edits/clears replace entries only within their intended scope. Reuse existing local cascade behavior for ordinary result corrections and report it separately from work held inactive by an upstream field change.

### Coordinate with the active multi-stage plan

`multi-stage-majors` tasks 7.1 and 8.6 plan manual seeding, ratings and format verification. Coordinate the shared organizer format and verified pre-start snapshot data once. This change does not depend on manual seed entry; if those tasks later ship verified explicit fields, they are authoritative and the same stage view still works. Test derivation with null seed lists even if explicit lists are later published. The active `event-structure` delta currently describes declared seed lists and a monolithic failure for late ratings; here the *resolved* field satisfies the team contract, and rating validation for fixture-capable stages prevents odds rather than losing fixtures. Flag that narrower behavior for reconciliation before syncing/archiving the overlapping specs; this change does not edit the active delta. Keep its declared format, counts, stage status/routing rules and snapshot provenance, and keep `match-results` and `stage-navigation` persistence/cascade semantics for ordinary in-stage edits.

## Risks / Trade-offs

- [A plausible result sits on an impossible pairing or relies on a hypothetical winner] → Count actual settled fixtures only and cover malformed, conflicting and incomplete cases with tests.
- [An official seed override or upstream correction changes bracket paths] → Keep original team-key entries and activate them only when compatible; make the inactive state visible and test reload and restoration.
- [A verified model snapshot isn't available or doesn't cover all possible participants] → Ship usable fixtures without model features until a later offline bundle has suitable data.
- [A new field reuses indexes from the old field] → Invalidate pending simulation work and cache entries on resolved field or model readiness changes, not only stage ID changes.

## Migration Plan

Keep the existing team-key storage and copy-only migration where possible; test older static-stage saves, including legacy Stage 2 migration. If retaining inactive data requires additional durable metadata, extend the existing versioned migration path and preserve its newer-version no-overwrite guard. Ship an updated offline bundle with the verified seed inputs and formats; verified snapshots can ship independently later. To roll back, keep the previous bundle and saved data intact; it will use its static fields and cannot display dynamically resolved ones. Do not recommend overwriting newer saves with an older build.
