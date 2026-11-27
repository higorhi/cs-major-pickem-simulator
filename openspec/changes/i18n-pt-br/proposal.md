# Proposal

## Why

The simulator is being shared with the Us Cara Gaming group, most of whom play and read in Brazilian Portuguese. Today every label, explanation and number format is English-only (about 3,800 words in ~320 places), which makes the deeper features (ranking biases, model check, Pick’Em rules) harder to follow for them.

## What Changes

- A **language selector** chip in the header’s top-right controls: English and Português (Brasil). The app opens in the browser’s language (pt-BR browsers get Portuguese), the choice is remembered, and switching re-renders immediately without losing state.
- **All user-facing text** is translatable: static page text, tooltips and screen-reader labels, text built in scripts (headlines, notices, drawer, dialogs, model check, explanations), messages from the data and import logic, and stage labels from event files.
- **Brazilian Portuguese translation** in the community’s vocabulary: Pick’Em becomes “redondo” (Gaules’ nickname); Stage, playoffs, Major, 3-0 / 0-3 stay as players say them; Bo3 / Bo5 become MD3 / MD5; upsets become “zebras”.
- **Busted badge:** a card that real results have made impossible to pass shows “Busted” (“Redondo esfolado”).
- **Locale formatting:** percentages, decimals, counts and dates follow the language (pt-BR: “53,3%”, “4,62”, “27 de nov.”).
- **Guards:** a test that both languages define the same keys and placeholders, and a scan that fails on hard-coded English in UI code.
- Out of scope: other languages (the structure allows adding them), translating team names, translating source/attribution titles of external pages.

## Capabilities

### New Capabilities
- `localization`: language choice and persistence, translatable text everywhere in the UI, locale-aware number and date formatting, and translation completeness guarantees.

### Modified Capabilities
- None in `openspec/specs/` (earlier capabilities are not archived yet). Stage labels in event data gain per-language variants, a backward-compatible addition to the event format from `multi-stage-majors`.

## Impact

- New `js/i18n.js` (pure: dictionaries lookup, interpolation, plurals, formatting) and `js/i18n/en.js`, `js/i18n/pt-BR.js`.
- `index.html`: static text marked for translation; language chip.
- `js/app/*.js`: every user-facing string goes through `t()`; number helpers use the active locale.
- `js/picks.js`, `js/events.js`, `js/storage.js`: messages and labels returned as keys plus values (or translated through an injected function) instead of English strings.
- `events/singapore-2026.js`: stage labels in both languages.
- `tests/`: key parity, placeholder parity, plural rules, formatting, and a hard-coded-text scan.
- README: how to add a language.
