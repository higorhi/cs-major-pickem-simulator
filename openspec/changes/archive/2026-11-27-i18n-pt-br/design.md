# Design

## Context

See proposal.md for motivation and `specs/localization/spec.md` for behavior. Current state:

- Static text lives in `index.html`; runtime text is built in `js/app/*.js` template strings; a few messages come from pure modules (`js/events.js` data warnings, `js/storage.js` import errors, `js/picks.js` slot labels).
- Numbers go through a handful of helpers (`pct`, `toFixed`, `toLocaleString("en-US")`), so formatting has few entry points.
- No build step; the bundle inlines scripts in `index.html` order. Pure modules have node tests.

## Goals / Non-Goals

**Goals:** switch language instantly without losing state; one place per language for all text; impossible to ship a half-translated key.

**Non-Goals:** right-to-left languages, server-side or URL-based locale routing, translating external source titles.

## Decisions

### 1. Flat keyed dictionaries with named placeholders and plural forms
`js/i18n/en.js` and `js/i18n/pt-BR.js` each register an object of `key: string | { one, other }` (e.g. `"drawer.toGo": { one: "{n} to go.", other: "{n} to go." }`, pt-BR `{ one: "Falta {n}.", other: "Faltam {n}." }`). `js/i18n.js` (pure, UMD) exposes `t(key, values)`, `setLocale`, `locale`, and uses `Intl.PluralRules` to choose the form. Missing keys fall back to English and log once in development.
- Alternative: ICU MessageFormat library — rejected (dependency, no build step; our needs are placeholders and one/other).

### 2. Static HTML through attributes
Elements carry `data-i18n="key"` (text), `data-i18n-html` (trusted markup with `<b>` etc.), `data-i18n-title`, `data-i18n-aria-label`, `data-i18n-placeholder`. `applyStatic()` walks them on load and on every language switch.

### 3. Runtime text through `t()`; re-render on switch
Every string in `js/app/*.js` uses `t()`. Switching language calls `applyStatic()` and the existing render functions (stage bar, timeline, pages, open drawer or dialog) from current state; simulations are not re-run (their data is language-free).

### 4. Pure modules return codes, the UI translates
`events.js` warnings, `storage.js` import results and `picks.js` labels return `{ code, values }` (or keys), translated by the UI. This keeps node tests language-independent and avoids passing a translator into pure logic.

### 5. Locale formatting helpers
`fmtPct(x, digits)`, `fmtNum(x, digits)`, `fmtInt(n)`, `fmtDate(iso)` use `Intl.NumberFormat` / `Intl.DateTimeFormat` with the active locale and replace `pct`, `toFixed` and `toLocaleString` in display code (not in data or keys).

### 6. Language default and storage
`major-sim:lang` holds `"en"` or `"pt-BR"`. Without it, `navigator.languages` starting with `pt` selects pt-BR. `<html lang>` follows the choice.

### 7. Event data labels
Stage labels may be a string or `{ en, "pt-BR" }`; `stageView` returns the label for the active language (string labels stay valid).

### 8. Busted badge
A pure check in `picks.js` / `playoffs.js` decides from real results alone whether a card can still meet its stage’s Pick’Em requirement (Swiss: right picks plus still-open picks below 5). A busted card shows a badge in place of its chance; the 0% chance stays in the tooltip. This is the one new behaviour in this change, added because its Portuguese label is the community joke.

### 9. Completeness checks
Node tests load both dictionaries and assert identical key sets and identical placeholder names per key. A scan test reads `index.html` (text nodes and the translatable attributes) and `js/app/*.js` template strings and fails on English words outside `t()` / `data-i18n`, with an allow-list for brand names and symbols.

## Glossary (pt-BR)

| English | Português (Brasil) |
|---|---|
| Pick’Em (in running text: “your Pick’Em”, “Pick’Em rules”) | Redondo (“seu redondo”, “regras do redondo”), Gaules’ nickname the community uses |
| Busted (card can no longer pass) | Redondo esfolado |
| Major, Stage, playoffs | Major, Stage, playoffs |
| USCG Pick’Em Simulator wordmark | unchanged (brand) |
| 3-0 / 3-1 or 3-2 / 0-3 | 3-0 / 3-1 ou 3-2 / 0-3 |
| Bo1 / Bo3 / Bo5 | MD1 / MD3 / MD5 |
| upset | zebra |
| Upsets slider (Chalk ↔ Chaos) | Zebras (Favoritos ↔ Caos) |
| My picks · Bracket · Odds · Model lab | Meus palpites · Chave · Chances · Laboratório |
| card | cartela |
| pick | palpite |
| Picks lock | Palpites travados |
| Enter round 3 results | Inserir resultados da rodada 3 |
| real result / what-if pin | resultado real / simulação manual (“e se”) |
| Maximize | Otimizar |
| chance of 5+ right | chance de acertar 5+ |
| Favorites win / Sampled draw | Favoritos vencem / Sorteio |
| ranking trust (Odds from) | Confiança no ranking (Chances de) |
| quarterfinal / semifinal / grand final | quartas / semi / grande final |
| advance | classificar |
| model check | checagem do modelo |

## Risks / Trade-offs

- [Portuguese is ~20–30% longer and breaks tight layouts (chips, card headers, timeline labels)] → Screenshot every page in pt-BR at 1440 and 1280 px; allow wrapping or shorten pt-BR strings where needed.
- [Long explanation texts read machine-like] → Written for this app in community style; user review of the explainer, tooltips and model check before archive.
- [Missed strings] → The hard-coded-text scan plus a Playwright pass that searches the rendered pt-BR page for common English words.

## Migration Plan

Additive. Saved data is unchanged; the language key is new. Default for existing users follows their browser.
