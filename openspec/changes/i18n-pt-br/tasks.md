# Tasks

## 1. Translation core

- [ ] 1.1 Add `js/i18n.js` (t with named placeholders, one/other plurals via Intl.PluralRules, English fallback, locale get/set) and empty `js/i18n/en.js` / `js/i18n/pt-BR.js`; verify with node tests for interpolation, plurals in both languages and fallback
- [ ] 1.2 Add locale formatting helpers (percent, decimal, integer, date) and replace display uses of `pct`, `toFixed` and `toLocaleString`; verify with tests for “53.3%” / “53,3%”, “4.62” / “4,62”, “50,000” / “50.000”, “Nov 27” / “27 de nov.”
- [ ] 1.3 Add the language chip in the header (English / Português (Brasil)), browser-based default, saved choice, `<html lang>`, and instant re-render of static text and all renderers without re-running simulations; verify in the browser that switching keeps stage, page, viewing point and cards, and that the choice survives a reload

## 2. Extract text

- [ ] 2.1 Mark all static text in `index.html` with `data-i18n*` attributes and move it to `en.js`; verify the English page renders identically (Playwright screenshot diff of every page)
- [ ] 2.2 Route all runtime text in `js/app/*.js` through `t()` with keys in `en.js`; verify English pages, drawer and dialogs render the same text as before
- [ ] 2.3 Make `events.js`, `storage.js` and `picks.js` return message codes / keys translated by the UI, and support per-language stage labels in event data; verify node tests still pass and messages render in the UI
- [ ] 2.4 Add the completeness tests (key and placeholder parity) and the hard-coded-text scan for `index.html` and `js/app/*.js`; verify they fail on a deliberately missing key and an untranslated string, then pass

- [ ] 2.5 Add the busted check (Swiss: right + open < 5; playoffs: the stage’s requirement can no longer be met) and the card badge; verify with node tests for busted / alive cards and in the browser with injected results

## 3. Brazilian Portuguese

- [ ] 3.1 Translate every key to pt-BR following the glossary (community vocabulary: redondo, redondo esfolado, Stage, playoffs, MD3, zebra); verify parity tests pass and a Playwright pass on every page in pt-BR finds no common English words
- [ ] 3.2 Fix pt-BR layout issues (chips, card headers, timeline, drawer, dialogs) found in screenshots at 1440 and 1280 px; verify no text overflows or clips

## 4. Integration

- [ ] 4.1 Update the README (adding a language), bundle, open the bundled file offline in both languages, and capture pt-BR screenshots of every page for the user’s review

## Workflow follow-up

- User reviews the pt-BR screenshots and the long explanation texts before archiving.
