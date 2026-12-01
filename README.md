# CS2 Major Pick’Em Simulator

**USCG Pick’Em Simulator**, made for Us Cara Gaming. A Pick’Em simulator for CS2 Majors: every stage of a Major (three 16-team Swiss stages and the 8-team playoffs), built around how a player uses Pick’Em.

- **Stage, then moment, then page.** Pick a stage at the top; its **timeline** (Picks lock → after each round → Final) shows how far the real stage has gone. By default, **Live** includes every entered result, even in an unfinished round. On **My picks**, choose a reached point for an exact snapshot. **Back to live** restores the live view even when you’re on the latest completed snapshot.
- **My picks**: build cards before the stage locks (drag and drop, or Maximize, which always uses the odds at picks lock, as in the game). After the lock, cards become tickets: the chance of reaching your target at the viewing point, a trend line from picks lock to now, and each pick marked right, wrong or still open. Playoff cards are 7-pick brackets scored on Valve’s three goals. “Does my card depend on which ranking you trust?” compares cards across 0–100% VRS.
  - By default, **After R4** compares with **After R3**, and **After SF** compares with **After QF**, regardless of where you were before. Picks lock has no earlier point. To compare a longer interval, choose **Compare** and activate any two reached points (by mouse, touch or keyboard), or drag between them with a mouse. The earlier point is always the baseline. **Clear comparison** keeps the later snapshot selected and restores the default comparison; clicking another point also exits the range.
  - **Chance over time** compares all complete cards for the current stage on a shared 0–100% scale. It appears below the cards once there are at least two cards and two reached points. Hover, tap, or focus a checkpoint to see everyone's odds without changing the replay. The chart uses today's picks, target, and model settings at each recorded results snapshot; a partial **Live** round is separate from completed rounds.
  - **Pick consensus** summarizes the complete cards on this stage, including imports. See how many cards picked each team for 3–0, Advance (3–1 or 3–2), or 0–3, plus a Swiss split pick when cards disagree on a bucket. In playoffs, see picks for champion or to reach the final (both predicted finalists count). These are card shares, not odds. Expand a team to see the names of the cards that picked it in that category.
  - Teams sort alphabetically within each Swiss pick group after placement. Their order within a group does not affect scoring or sharing. Playoff picks stay in bracket order.
  - **Copy picks as image** captures the current card layout, including the artwork, glass tiles, visible stats and charts, as one high-resolution PNG. All cards are included, even below the fold. If clipboard image writes are blocked, use the download link.
- **Share cards**: Export gives a compact `USCG3:` share code for supported events, or a JSON file with your cards only. Import also accepts older `USCG2:` and `USCG1:` codes. Use the JSON file when sharing with someone on an older version.
- **Share match results**: Use **Export match results** below the stage timeline to copy a compact `M1:` share code or download a JSON file of the selected Major’s locally saved results from every stage, even when viewing a replay. A friend selects the same Major, chooses **Import match results**, pastes the code or selects the file, then previews and applies the changes. The import keeps local results not listed in the export and uses the imported winner for conflicting local results; official results take precedence. Inactive results are kept but do not count unless their fixtures become valid. This works offline and updates the recipient’s pick tracking and available odds without changing their cards or settings.
- **Enter results** from the timeline: a short list of the round’s matches; simulations and cards update right away. Shipped results (finished stages) are read-only; a model check scores each ranking blend against them.
- **Bracket**: pick winners to reveal later matches, or turn on **Show projected results** to preview how the favorites would advance. What-if picks are saved per event and stage in this browser, not in the HTML file. Historical replay is read-only.
- **Odds**: finish (or round) odds, insights, whose fate depends on the ranking, and the model check.
- **Simulation progress**: a blue fill moves across the header while the current odds are calculating. The subtitle shows the percentage, with the bracket count available on hover or to screen readers.
- **Model lab**: upsets level with a live Bo1 preview of the selected stage’s two highest-VRS teams, ranking trust, bracket count and seed, editable team adjustments, head-to-head and the ranking-bias explainer.
- **Teams**: published global VRS and HLTV ranks and points at invite time, sortable for the selected stage or the entire Major. Hover or focus a logo tile to preview the lineup. Open it for points, sources, confirmed stand-ins, and read-only stage model strength when available.
- Glass interface with the CS2 logo and a blurred backdrop; liquid refraction in Chromium; motion respects “reduce motion”.

## Run

[Open the simulator on GitHub Pages](https://higorhi.github.io/cs-major-pickem-simulator/). Saved cards are specific to the browser and site; use Export and Import to move cards from a local copy.

Open `index.html` directly (no build, no server needed), or `npm start` and visit http://localhost:8080.
`npm run bundle` writes a single shareable file to `dist/pickem-simulator.html`.
`npm test` runs the engine tests (Node 18+).
`npm run logos` downloads any missing team logos from Liquipedia into `assets/logos/` (the bundle embeds them, so the single file works offline).

## Add a new Major / stage

An event file describes one Major and all its stages. Create `events/<your-event>.js` and add a
`<script src="events/<your-event>.js"></script>` line in `index.html` after `js/events.js` and before `js/app.js`.

- `teams`: every team in the event, by short key, with `name`, `logo` and an optional `adjust` (manual Elo tweak for the whole event).
- `rankingEditions` (optional): store each published global snapshot once, keyed first by `vrs` or `hltv`, then by publication date. Each edition provides `{ source: { label, url }, entries: { [teamKey]: { rank?, points? } } }`. Omit values the edition does not verify. Older events can still use display-only `majorRankings`.
- `majorRoster` (optional, display-only): by team key, `{ asOf, sources: [{ label, url }], players: [{ name, standIn?, replaces? }], corrections? }`. Bundle a dated, sourced playing five per team. An optional correction has its own date, sources and playing five, and can specify a `stage` ID. Use ISO dates and HTTP(S) source links; leave unverified lineups out rather than filling them with current rosters.
- `stages[]`: in play order. Each has an `id`, a `label`, a `startDate` (first match, `YYYY-MM-DD`) and a `type` (`swiss` or `playoffs`).
  - `seeds`: team keys, best seed first (16 for Swiss, 8 for playoffs), or `null`. A valid explicit list always wins over qualification; without either source the stage stays unset.
  - `qualification` (optional): `{ from: "stage-2", invites: [/* eight team keys in seed order */] }` for a Swiss destination, or `{ from: "stage-3" }` for playoffs. The source must be an earlier Swiss stage. Once its 33 real fixtures settle, the eight qualifiers follow the invites (if any), ordered by record, then final Buchholz (opponents’ final wins minus losses), then initial seed. A team cannot appear as both an invite and a qualifier.
  - `series` (Swiss): `deciders-bo3` (Bo3 only for advancement / elimination matches) or `all-bo3`. `rounds` (playoffs): best-of per round. Declare the organizer’s actual format; the legacy defaults are not evidence of it.
  - `rankingDates` (optional): select the stage's latest pre-stage editions with `{ vrs, hltv }`. Teams displays those editions in both scopes. The model uses the same points when both dates precede `startDate` and every team in the resolved field has points from both editions. Missing or late editions leave odds unavailable. Existing events can still supply stage model points using `ratings: { asOf: { vrs, hltv }, values: { [teamKey]: { vrs, hltv } } }`.
  - `officialResults` (optional, completed Swiss stages with explicit seeds): a full verified match preset in the same row format as `results`. The app loads it once when there is no saved results state. Users can edit, clear, or restore it. Model lab reads the verified preset independently of those edits.
  - `results` (optional): real results, each `{ round, a, b, winner }` by team key. Only actual pairings with eligible winners count. Valid bundled results take precedence over saved winners for the same fixture. Replays, what-if picks and projections do not affect qualification.
  - `cards` (optional): default Pick’Em cards by team key.

Invalid field definitions fail validation; invalid bundled result entries are ignored with a warning.

Singapore’s Teams directory covers all 32 teams and shows the selected stage’s published ranking editions. Its November 30 lineup snapshot uses the [HLTV Major coverage hub](https://www.hltv.org/major), its stage lineup pages, and dated substitution reporting. The published playing fives include five confirmed stand-ins, not unused reserves or coaches.

`MajorSim.resolveEvent(event, savedResultsForStage)` returns a `Map` by stage ID. Pass the full saved team-key results for each stage, not a replay subset. Each view has settled `results` and its valid bundled subset `shippedResults` (both maps from match key to winner index), `warnings` for rejected entries, and `replaced` match keys for saved winners overridden by bundled winners. `inactiveResults` contains the original, well-formed saved rows whose field or fixture is unavailable; the resolver does not write or discard saved data. `qualifiers` is the final ordered list of team keys for a completed Swiss stage, otherwise `null`. `qualification` is `null` without a dependency; otherwise `{ from, settled, reason? }` describes whether the destination field can open (an explicit list bypasses the dependency). A view with teams but `ratingReady: false` has `null` for both ratings on every team. `stageView(event, stageId)` remains a static, bundled-only lookup.

A minimal static example (this exact block is checked by `npm test`):

```js
(self.MajorEvents = self.MajorEvents || []).push({
  id: "example-major-2027",
  name: "Example Major 2027",
  sources: [{ label: "Valve Major supplemental rulebook", url: "https://github.com/ValveSoftware/counter-strike_rules_and_regs" }],
  teams: {
    vit: { name: "Vitality", logo: "https://example.org/vit.png" },
    spi: { name: "Spirit", logo: "https://example.org/spi.png" },
    mouz: { name: "MOUZ", logo: "https://example.org/mouz.png" },
    fal: { name: "Falcons", logo: "https://example.org/fal.png" },
    fur: { name: "FURIA", logo: "https://example.org/fur.png" },
    aur: { name: "Aurora", logo: "https://example.org/aur.png" },
    bb: { name: "BetBoom", logo: "https://example.org/bb.png" },
    leg: { name: "Legacy", logo: "https://example.org/leg.png" },
    navi: { name: "NAVI", logo: "https://example.org/navi.png" },
    mgz: { name: "The MongolZ", logo: "https://example.org/mgz.png" },
    g2: { name: "G2", logo: "https://example.org/g2.png" },
    fut: { name: "FUT", logo: "https://example.org/fut.png" },
    nem: { name: "Nemiga", logo: "https://example.org/nem.png" },
    pari: { name: "PARIVISION", logo: "https://example.org/pari.png" },
    nip: { name: "NIP", logo: "https://example.org/nip.png" },
    fly: { name: "FlyQuest", logo: "https://example.org/fly.png" },
  },
  stages: [
    {
      id: "stage-3", startDate: "2027-06-10", label: "Stage 3", type: "swiss", series: "all-bo3",
      seeds: ["vit", "spi", "mouz", "fal", "fur", "aur", "bb", "leg", "navi", "mgz", "g2", "fut", "nem", "pari", "nip", "fly"],
      ratings: {
        asOf: { vrs: "2027-06-01", hltv: "2027-06-08" },
        values: {
          vit: { vrs: 2000, hltv: 1000 },
          spi: { vrs: 1975, hltv: 945 },
          mouz: { vrs: 1950, hltv: 890 },
          fal: { vrs: 1925, hltv: 835 },
          fur: { vrs: 1900, hltv: 780 },
          aur: { vrs: 1875, hltv: 725 },
          bb: { vrs: 1850, hltv: 670 },
          leg: { vrs: 1825, hltv: 615 },
          navi: { vrs: 1800, hltv: 560 },
          mgz: { vrs: 1775, hltv: 505 },
          g2: { vrs: 1750, hltv: 450 },
          fut: { vrs: 1725, hltv: 395 },
          nem: { vrs: 1700, hltv: 340 },
          pari: { vrs: 1675, hltv: 285 },
          nip: { vrs: 1650, hltv: 230 },
          fly: { vrs: 1625, hltv: 175 },
        },
      },
      results: [{ round: 1, a: "vit", b: "navi", winner: "vit" }],
      cards: [{ name: "Card A", threeZero: ["vit", "spi"], advance: ["mouz", "fal", "fur", "aur", "navi", "mgz"], zeroThree: ["nip", "fly"] }],
    },
    { id: "playoffs", label: "Playoffs", type: "playoffs", rounds: [3, 3, 5], seeds: null },
  ],
});
```

## Layout

| File | Purpose |
| --- | --- |
| `js/engine.js` | Swiss pairing and simulation (pure logic) |
| `js/model.js` | VRS / HLTV → win probabilities |
| `js/picks.js` | Pick’Em scoring and card optimisation |
| `js/events.js` | Event validation and stage conversion |
| `js/storage.js` | Saved data: keys, versions, migrations |
| `js/app/core.js` | UI core: state, persistence, event loading, simulation runs, routing, motion helpers |
| `js/app/timeline.js`, `js/app/results.js`, `js/app/trend.js` | Stage timeline, results drawer, chance-over-time trend |
| `js/app/pickem.js` | Pick’Em panel and cards-across-weights chart |
| `js/app/pickem-playoffs.js` | Playoff Pick’Em cards (7-pick bracket) |
| `js/playoffs.js`, `js/app/scenario-playoffs.js` | Playoff engine and bracket view |
| `js/app/scenario-swiss.js` | Swiss bracket view (Bracket page) |
| `js/app/lab.js` | Odds and Model lab pages |
| `js/backtest.js`, `js/app/backtest.js` | Model check for finished stages |
| `js/i18n.js`, `js/i18n/*.js` | Translation, plurals and locale formatting; one dictionary per language |
| `events/*.js` | Per-event data |
| `tests/` | Rules, model, Monte Carlo sanity and translation completeness tests |

## Languages

The app ships in English and Português (Brasil). It opens in the browser’s language (Portuguese browsers get pt-BR), and the chip at the top right switches and remembers the choice.

- **Text lives in `js/i18n/<locale>.js`**, one flat `key: text` map per language. Text may contain `{name}` placeholders and trusted markup; counts use `{ one, other }` (and `zero` where the language treats 0 like 1, as Portuguese does).
- **Static page text** in `index.html` names its key with `data-i18n` (text), `data-i18n-html`, `data-i18n-title`, `data-i18n-aria-label` or `data-i18n-placeholder`. **Script text** calls `t("key", values)`, or `th()` when the values are user or data strings going into markup.
- **Numbers and dates** go through `pct`, `fmtNum`, `fmtInt` and `fmtDate` so they follow the language.
- **Stage labels** in event files may be a string or `{ en: "…", "pt-BR": "…" }`.
- **Sentences about one round** get a key per round (`….swiss`, `….po1`–`….po3`), because some languages inflect around round names.

To add a language: copy `js/i18n/en.js` to `js/i18n/<locale>.js`, translate every entry, add the locale to `LOCALES` and `LOCALE_NAMES` in `js/i18n.js`, add a menu entry in the language chip in `index.html`, and load the file after `en.js`. `npm test` fails until every key and placeholder matches English, and when page or script text bypasses translation.

Portuguese follows the community’s vocabulary: the Pick’Em is the **redondo** (a busted card is a **redondo esfolado**), cards are **cartelas**, picks are **palpites**, upsets are **zebras**, Bo3 is **MD3**; Stage, playoffs and Major stay as they are.

## Backgrounds

Open the picture icon in the header to choose Classic, Classic · Crossfire, or one of three CS map-inspired backdrops: Dust II’s A site at sunset, Mirage’s A site and Inferno’s B site. Classic · Crossfire is the default. The picker previews changes live and remembers your choice in this browser.

## Assets

- `assets/logos/`: team logos fetched from Liquipedia (CC-BY-SA 3.0) with `npm run logos`. The symbol-only icons for Falcons, FURIA, Legacy, Nemiga, and Vitality are from the [HLTV Singapore Major event page](https://www.hltv.org/events/8302/pgl-major-singapore-2026).
- `assets/brand/cs2-logo.svg`: Counter-Strike 2 wordmark (Wikimedia Commons, public domain).
- `assets/brand/background.jpg`: original Classic backdrop.
- `assets/brand/classic-crossfire.png`: blue-and-orange Classic variant.
- `assets/brand/{dust-ii-a-site-sunset,mirage-a-site-dramatic,inferno-b-site}.png`: map-inspired backgrounds for the picker.
- `assets/fonts/audiowide.woff2`: Audiowide by Astigmatic (SIL Open Font License), used for the USCG wordmark.
