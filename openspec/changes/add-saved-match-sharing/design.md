# Design

## Context

See `proposal.md` for motivation. The app saves team-keyed results per event and stage alongside cards and stage preferences. `js/app/core.js` maintains a stage-save cache and resolves the event from canonical saved rows, while replay filters only the view. `js/events.js` resolves qualification in stage order, gives valid shipped results precedence, and holds incompatible saved rows inactive. `js/app/share-cards.js` already provides an offline JSON download and preview/confirm file flow, but its format is expressly cards-only.

## Goals / Non-Goals

**Goals:** Reuse canonical saved rows, event resolution and existing offline UI patterns. Keep file parsing and merge planning testable without a browser, and distinguish persistent saves from session-only updates.

**Non-Goals:** No local storage schema change, card-format change, new runtime dependency, server, or second fixture engine.

## Decisions

1. **Use a dedicated versioned JSON envelope.** Use a results-specific `kind`, a transport `v`, the event ID, and a map from stage IDs to `{ round, a, b, winner }` arrays using stable team keys. Iterate the selected event's declared stages and read canonical stage saves rather than the current results map; that includes inactive and off-screen rows without accidentally exporting shipped-only or hypothetical results. Omit empty stage arrays. A full storage backup would expose private/unrelated data; a card-style compressed share code is unnecessary for file exchange.
2. **Build a read-only merge plan before confirmation.** Validate the envelope, matching event, configured stage IDs, valid round numbers, distinct nonempty team keys and participant winners; reject duplicate fixture identities in the file rather than picking a winner based on row order. Do not require team keys to exist in the current snapshot or stage field: an import can unlock stages or change qualifiers, and a key missing from the recipient's build can remain inactive without losing an otherwise valid row. Use the identity underlying `mergeStageResults` (round and unordered team pair) within each stage. Overlay every incoming stage together and pass the candidate full event to `resolveEvent`; use settled, official and inactive results to report the effect. Keep the previous local row, if any, for incoming fixtures with an authoritative shipped result. Deduplicate unchanged rows and preserve unmatched rows. This is safer than translating to seed indices or applying one round at a time through manual result editing, which can clear dependent rows.
3. **Persist only touched results and refresh once.** Recheck the selected event and merge inputs on confirmation; if the preview changed, show the updated preview before writing. Preserve each stage record's other fields, use the stage-save abstraction, and report write failures per stage rather than claiming atomic persistence across browser storage keys. Use the existing session fallback for ordinary storage failures; don't bypass the newer-format write guard. Re-resolve the event from the resulting save state and reload the current stage through the existing stage-load path. Preserve the selected stage and page, return to Live so new results are visible, reset stale simulation work, and let normal model readiness and replay rules govern forecasts. Avoid copying cached odds because the recipient's cards, model settings and data snapshot can differ.
4. **Keep result sharing discoverable and distinct.** Place explicitly labeled actions with the Major/stage controls so import is available on first use, even if the selected stage has no field. Reuse the existing dialog and download conventions, with localized preview, errors and completion messages. Keep card sharing unchanged and verify that the new controls are usable in the offline bundle and phone layout.

## Risks / Trade-offs

- An older app or mismatched event snapshot may not recognize the file → reject unsupported formats/events with an actionable message; hold structurally valid rows that do not currently resolve to fixtures.
- A local correction can change downstream fixtures → report inactive rows, preserve their keys, and ensure they cannot influence qualification or probabilities while incompatible.
- Multi-stage writes can partly fail → report affected stages and whether changes are session-only; never report the entire update as saved when it is not.

## Migration Plan

No migration is needed. Imports write the existing stage results format. Older app builds will not offer the new import action, but persisted results remain in the existing save format and can still be opened by builds that already support that format.
