# Tasks

## 1. Display data and provenance

- [x] 1.1 Add optional display-only event-wide ranking editions and Major roster metadata. Document the schema in `README.md`. In `tests/events.test.js` and `tests/qualification.test.js`, prove that absent or incomplete display data leaves model readiness, points, seeds, fixtures and qualification unchanged, and valid per-system display data survives incomplete model ratings. Check that invalid display metadata is not rendered as verified data.
- [x] 1.2 Reuse Singapore’s cited Nov 2 global VRS invite edition and verify the closest dated pre-Major HLTV global edition to Nov 2 (same day if published; earlier on ties). Capture published ranks and points from those two editions for all 32 Major teams, including FURIA and Vitality. Retain exact edition links, report gaps, and test that both scopes keep identical dates, points and ranks across stage changes. Do not collect stage-specific display editions or change model inputs.
- [x] 1.3 Capture all 32 Singapore registrations from HLTV’s Major tracker and bundle verified fives, snapshot dates, tracker links and confirmed stand-ins or scoped corrections. Use dated organizer or team announcements to clarify ambiguous entries or substitutions. Document gaps and verify a confirmed stand-in, an unknown lineup and a roster with unavailable model odds using fixtures. Do not require external lookups to use the shipped data.

## 2. Teams tab and model-control separation

- [x] 2.1 Wire the fifth tab, hash route, linked panels and keyboard navigation in `index.html`, `js/app/core.js` and CSS. Use browser checks for `#teams`, a full Teams deep link to a pending stage, legacy aliases, default My picks, stage changes, and glass pill/focus behavior at narrow widths.
- [x] 2.2 Move the table into Teams with stage scope, All Major teams, per-system rank/points, edition dates/sources and stable sorting. Test that global ranks survive filtering, unknown ranks sort last, and unresolved/no-odds stages never show stale rows or change simulation ordering. Update the README feature list.
- [x] 2.3 Add team-keyed keyboard-accessible disclosures with verified Major lineup details, unavailable states and separate read-only stage signal strengths. Confirm that strength appears only for eligible rows and that editable event Elo adjustments and stage overrides remain in Model Lab with their existing precedence and persistence.
- [x] 2.4 Add English and pt-BR Teams strings and use locale formatters. Extend `tests/i18n.test.js` coverage and verify in a phone-sized browser that both ranks and points remain readable and a language change preserves scope, sort, open rows and current viewing point.

## 3. Upsets preview

- [x] 3.1 Add deterministic preview pair and curve logic using raw VRS in seed-order ties and the full existing model at each step. Extend model tests for the expected Singapore Stage 1 (PARIVISION–Liquid) and Stage 2 (NAVI–The MongolZ) pairs, ties, 66 inclusive samples, complementary chances, auto/manual HLTV calibration, ranking weight and effective adjustments, and parity with the existing blended Bo1. Assert that preview calculation neither mutates the field/settings nor launches simulations.
- [x] 3.2 Replace the old aggregate example with localized live odds and a compact accessible curve, keeping custom pair selection in Head-to-head. Verify in browser that pointer and keyboard changes update odds without a pair swap or extra bracket runs; cover current/default overlap, an in-range off-step and an out-of-range advanced value, changed fields, and no ready model. Update the Model Lab description in `README.md`.

## 4. Integrated regression

- [x] 4.1 Run `npm test` and `npm run bundle`. Open the standalone HTML with network disabled, test Teams and the preview in English and pt-BR using touch-sized and desktop layouts, keyboard and reduced motion, and verify source labels remain visible without a request, no page-level horizontal overflow, and existing seeded results, Pick’Em hypothesis, saved adjustments and share links still work.
