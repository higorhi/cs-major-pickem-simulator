/* UI core: shared state, helpers, persistence, event loading, simulation runs, view mode, tabs and boot. */
(() => {
  "use strict";

  const App = (window.App = window.App || {});

  const S = window.MajorSim;
  const I18N = window.MajorI18n;
  const { t, fmtNum, fmtInt, fmtDate } = I18N;
  const N = 16;
  const DEFAULT_SEED = 20261127;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (x, d = 1) => I18N.fmtPct(x, d);
  const signed = (x) => (x >= 0 ? "+" : "−") + Math.abs(Math.round(x));
  /** Translated text with every value HTML-escaped, for markup built from user or data strings. */
  const th = (key, values = {}) => t(key, Object.fromEntries(Object.entries(values).map(([k, v]) => [k, k === "n" ? v : esc(v)])));
  /** A stored notice ({ key, values } or "") in the current language. */
  const noticeText = (n) => (n ? t(n.key, n.values) : "");
  const events = window.MajorEvents || [];
  const SWEEP = [0, 0.25, 0.5, 0.75, 1];   // VRS weights every simulation run covers
  const MAX_PER_WEIGHT = 200000;
  const CARD_COLORS = ["var(--accent)", "var(--warn)", "var(--good)", "#b98cff", "#ff6ec7", "#3fd7ff", "#ff9a3c", "#c8e66a"];
  const MAX_CARDS = 8;
  /** Short tag for a card on pool chips and bracket badges: "Card A" / "Cartela A" → "A", "Higor" → "HI". */
  const cardTag = (card) => {
    const m = /^\p{L}+ (\w)$/u.exec(card.name.trim());
    return m ? m[1] : (card.name.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2).toUpperCase() || "?");
  };
  const defaultCardName = (letter) => t("card.defaultName", { letter });
  const cardNameInput = (card, c) => `<input class="card-name" data-card="${c}" value="${esc(card.name)}" maxlength="24" spellcheck="false"
    aria-label="${t("card.nameLabel")}" title="${t("card.nameTitle")}">`;

  const newSingle = (forced = new Map(), draftUnavailable = false) => ({
    projected: false, entry: "pin", forced, undoPins: null, draftUnavailable, result: null,
    flow: [], ribbons: [], focused: null, openRound: 1, lastUnlocked: 0, jumpRound: null, notice: "",
  });

  const state = {
    event: null,
    stage: null,
    teams: [],
    settings: { ...S.DEFAULT_SETTINGS },
    adjusts: [],
    model: null,
    single: newSingle(),
    results: new Map(),   // real results: matchKey -> winner index
    many: { count: 50000, seed: DEFAULT_SEED, token: 0, running: false, data: null, pendingKey: null, view: "avg", sort: { key: "qual", dir: -1 }, timer: 0, status: null },
    sweepMetric: "p",
    maxGoal: "p",
    cards: [],
    target: 5,
    poolMetric: 1,
    hideScores: false,
    builderHidden: false,
    matrixFmt: "bo1",
    matchup: { a: 0, b: 1 },
    dataWarnings: [],     // { code, values } from the event data checks
    eventAdjusts: {},     // manual Elo per team key for the whole event
    overrides: {},        // per-stage manual Elo overrides by team key
    shippedResults: new Map(),
    replay: null,         // null = latest; otherwise the last round whose real results are shown
    editing: {},          // stage id -> true while editing picks after the lock
    countLast: {},        // card index -> last headline value, for count-up animations
    activeCard: null,     // card being edited (pool dims its teams)
    editOpenedUnlocked: {}, // stage id -> builder was open before the stage locked
  };

  // ------------------------------------------------------------ shared helpers

  const scoresHTML = (i, cls = "scores") => `<span class="${cls}"><span><i>VRS</i><b class="num">${state.teams[i].vrs}</b></span><span><i>HLTV</i><b class="num">${state.teams[i].hltv}</b></span></span>`;

  function teamChip(i) {
    const t = state.teams[i];
    return `<span class="team" title="${esc(t.name)} · VRS ${t.vrs} · HLTV ${t.hltv}"><img class="logo" src="${esc(t.logo)}" alt="" decoding="async" draggable="false" referrerpolicy="no-referrer">` +
      `<span class="mono">${esc(t.name.slice(0, 2).toUpperCase())}</span><span class="name">${esc(t.name)}</span></span>`;
  }
  const teamLogo = (i) => {
    const t = state.teams[i];
    return `<img class="logo" src="${esc(t.logo)}" alt="" decoding="async" draggable="false" referrerpolicy="no-referrer"><span class="mono">${esc(t.name.slice(0, 2).toUpperCase())}</span>`;
  };
  // Logos come from the HLTV CDN; fall back to initials when offline.
  document.addEventListener("error", (e) => {
    const img = e.target;
    if (img instanceof HTMLImageElement && img.classList.contains("logo")) {
      img.hidden = true;
      img.nextElementSibling?.classList.add("show");
    }
  }, true);

  // ------------------------------------------------------------ persistence

  // Keys written by the single-stage version; read (never deleted) during migration.
  const LEGACY_KEYS = { "singapore-2026:stage-2": "major-sim:singapore-2026-stage2" };
  function storageBackend() {
    try {
      localStorage.getItem("major-sim:probe");
      localStorage.setItem("major-sim:probe", "1");
      localStorage.removeItem("major-sim:probe");
      return localStorage;
    } catch { return null; }
  }
  const store = S.createStore(storageBackend(), LEGACY_KEYS);
  const unsavedDrafts = new Map();
  const draftScope = () => JSON.stringify([state.event.id, state.stage.id]);

  /** Persists the active stage's explicit pins, retaining a stable-key snapshot on failure. */
  function saveBracketDraft() {
    if (!simulatable(state.stage)) return false;
    const { forced } = state.single, { id, keys } = state.stage;
    const saved = store.writeBracketDraft(state.event.id, id, forced, keys);
    const scope = draftScope();
    if (saved) unsavedDrafts.delete(scope);
    else unsavedDrafts.set(scope, S.resultsToKeys(forced, keys));
    state.single.draftUnavailable = !saved;
    return saved;
  }

  /** Real results the user entered (shipped ones live in the event file). */
  const ownResults = () => new Map([...state.results].filter(([key]) => !state.shippedResults.has(key)));
  /** Real results in effect: all of them, or only rounds up to the replay point. */
  const activeResults = () => (state.replay == null ? state.results
    : new Map([...state.results].filter(([key]) => Number(key.split(":")[0]) <= state.replay)));

  function save() {
    if (!state.stage || !state.stage.teams) return;
    const keys = state.stage.keys;
    store.writeShared({ settings: state.settings, count: state.many.count, seed: state.many.seed });
    store.writeEvent(state.event.id, { adjusts: state.eventAdjusts });
    store.writeStage(state.event.id, state.stage.id, {
      cards: S.cardsToKeys(state.cards, keys), target: state.target, view: state.many.view,
      results: S.resultsToKeys(ownResults(), keys), overrides: state.overrides,
    });
    if (!store.available) state.single.draftUnavailable = true;
  }

  /** Effective manual adjustment per team in the current stage: stage override, else event-wide value, else event file default. */
  function computeAdjusts() {
    state.adjusts = S.effectiveAdjusts(state.teams, state.eventAdjusts, state.overrides);
  }

  // ------------------------------------------------------------ event and stage loading

  const PAGES = ["picks", "bracket", "odds", "model"];
  const LEGACY_PAGES = { scenario: "bracket", lab: "model" };
  /** Starter cards from the event file; their "Card A"-style names follow the language they are created in. */
  const defaultCards = (view) => view.cards.map((c) => ({
    name: c.name.replace(/^Card ([A-H])$/, (_, letter) => defaultCardName(letter)), slots: c.slots.map((s) => [...s]),
  }));
  const simulatable = (view) => !!view && !!view.teams && (view.type === "swiss" || view.type === "playoffs");
  /** Stage label in the current language (event data may give { en, "pt-BR" }). */
  const stageName = (stage) => I18N.pick(stage.label);
  /** A stage view whose `label` follows the current language. */
  function localizedView(view) {
    const raw = view.label;
    return Object.defineProperty(view, "label", { get: () => I18N.pick(raw), enumerable: true, configurable: true });
  }

  /** Status of any stage of the current event, counting shipped and saved results. */
  function stageStatusOf(event, stageId) {
    const view = S.stageView(event, stageId);
    if (!view.teams) return "unset";
    if (state.stage && state.event === event && state.stage.id === stageId && simulatable(view)) return S.stageStatus(view, state.results.size);
    const saved = store.readStage(event.id, stageId);
    const entered = S.resultsFromKeys(saved && saved.results, view.keys);
    return S.stageStatus(view, S.mergeResults(S.checkShippedResults(view).kept, entered).merged.size);
  }

  /** First live stage, else the first upcoming stage with teams, else the last stage. */
  function defaultStageId(event) {
    const statuses = event.stages.map((st) => [st.id, stageStatusOf(event, st.id)]);
    const pick = statuses.find(([, s]) => s === "live") || statuses.find(([, s]) => s === "upcoming");
    return (pick || statuses[statuses.length - 1])[0];
  }

  function loadStage(eventId, stageId) {
    const event = events.find((e) => e.id === eventId) || events[0];
    if (!event.stages.some((st) => st.id === stageId)) stageId = defaultStageId(event);
    const view = localizedView(S.stageView(event, stageId));
    state.event = event;
    state.stage = view;
    state.eventAdjusts = { ...((store.readEvent(event.id) || {}).adjusts || {}) };
    state.replay = null;
    document.body.classList.toggle("stage-unset", !simulatable(view));
    document.body.classList.toggle("stage-playoffs", view.type === "playoffs");
    if (!simulatable(view)) {
      state.single = newSingle();
      renderStageBar();
      renderStageTexts();
      App.renderTimeline();
      clearTimeout(state.many.timer);
      state.many.token++;
      return;
    }

    const saved = store.readStage(event.id, stageId) || {};
    state.teams = view.teams;
    state.overrides = { ...(saved.overrides || {}) };
    computeAdjusts();
    const cards = S.cardsFromKeys(saved.cards, view.keys);
    state.cards = cards.length ? cards : defaultCards(view);
    if (view.type === "playoffs") state.cards = state.cards.filter((c) => c.picks);
    if (!state.cards.length) state.cards = [view.type === "playoffs" ? App.emptyPlayoffCard(defaultCardName("A")) : { name: defaultCardName("A"), slots: [[-1, -1], new Array(6).fill(-1), [-1, -1]] }];
    state.target = saved.target || 5;
    state.many.view = saved.view === "avg" || Number.isInteger(saved.view) ? saved.view : "avg";
    const unsaved = unsavedDrafts.get(draftScope());
    const forced = unsaved ? S.resultsFromKeys(unsaved, view.keys) : store.readBracketDraft(event.id, stageId, view.keys);
    state.single = newSingle(forced, !!unsaved || !store.available);
    state.many.data = null;
    state.many.pendingKey = null;
    state.matchup = { a: 0, b: 1 };
    state.activeCard = null;

    const shipped = S.checkShippedResults(view);
    const { merged, replaced } = S.mergeResults(shipped.kept, S.resultsFromKeys(saved.results, view.keys));
    state.shippedResults = shipped.kept;
    state.results = merged;
    state.dataWarnings = shipped.warnings;
    if (replaced.length) state.single.notice = { key: "notice.replacedByOfficial", values: { n: replaced.length } };
    updateModel();
    App.settleResults();
    // Evaluate restored pins against settled real results and the newly loaded model.
    App.reconcileBracketPins();
    save();
    if (store.newerData) state.dataWarnings = [...state.dataWarnings, { code: "newerData", values: {} }];

    renderStageTexts();
    App.renderTimeline();
    App.renderPickem();
    App.buildRatingsTable();
    App.renderAbout();
    App.syncControls();
    $("oddsView").value = $("oddsViewLab").value = String(state.many.view);
    $("rankChipLabel").textContent = state.many.view === "avg" ? t("common.blendAll") : weightLabel(SWEEP[state.many.view]);
    renderModel(true);
  }

  /** Titles and notes that depend on the stage type, in the current language. */
  function renderStageTexts() {
    const view = state.stage, event = state.event, po = view.type === "playoffs";
    $("eventLabel").textContent = `${event.name} · ${view.label}`;
    document.title = `USCG Pick’Em Simulator · ${event.name} ${view.label}`;
    $("scenarioTitle").textContent = t(po ? "bracket.titlePlayoffs" : "bracket.titleSwiss");
    $("scenarioLede").innerHTML = t(po ? "bracket.ledePlayoffs" : "bracket.ledeSwiss");
    $("finishTitle").textContent = t(po ? "odds.titlePlayoffs" : "odds.titleSwiss");
    $("sensTitle").textContent = t(po ? "odds.sensTitlePlayoffs" : "odds.sensTitleSwiss");
    $("sensMetric").textContent = t(po ? "odds.sensMetricPlayoffs" : "odds.sensMetricSwiss");
    if (!simulatable(view)) {
      $("stageEmpty").innerHTML = view.teams
        ? `<h2>${esc(view.label)}</h2><p class="lede">${t("stage.unsupported")}</p>`
        : `<h2>${th("stage.unsetTitle", { stage: view.label })}</h2><p class="lede">${th("stage.unsetText", { stage: view.label })}</p>`;
    }
  }

  function renderStageBar() {
    $("stageBar").innerHTML = state.event.stages.map((st) => {
      const status = stageStatusOf(state.event, st.id);
      const current = st.id === state.stage.id;
      return `<button class="stage-btn ${status}" data-stage="${esc(st.id)}" aria-current="${current ? "page" : "false"}">
        <span class="stage-name">${esc(stageName(st))}</span><span class="stage-badge">${t("stage.status." + status)}</span></button>`;
    }).join("");
  }

  // ------------------------------------------------------------ motion helpers

  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const EASE_OUT = "cubic-bezier(.16, 1, .3, 1)", EASE_IN = "cubic-bezier(.7, 0, .84, 0)";
  /** Duration grows with distance, like a physical panel: 220 ms for small moves up to 480 ms. */
  const durationFor = (px) => Math.round(Math.min(480, 220 + Math.log2(1 + Math.abs(px)) * 26));

  /** Animates the height of an element between two measured values; resolves when done. */
  function animateHeight(el, from, to, easing) {
    if (reducedMotion() || !el.animate) return Promise.resolve();
    const anim = el.animate([{ height: from + "px", opacity: from ? 1 : 0 }, { height: to + "px", opacity: to ? 1 : 0 }],
      { duration: durationFor(to - from), easing });
    return anim.finished.catch(() => {});
  }

  /** Every <details> opens and closes with a height animation instead of a jump. */
  function bindDetailsMotion() {
    document.addEventListener("click", (e) => {
      const summary = e.target.closest("details > summary");
      if (!summary || reducedMotion()) return;
      const details = summary.parentElement;
      const body = [...details.children].find((c) => c !== summary);
      if (!body) return;
      e.preventDefault();
      if (details.open) {
        const h = body.offsetHeight;
        body.style.overflow = "hidden";
        animateHeight(body, h, 0, EASE_IN).then(() => { details.open = false; body.style.overflow = ""; });
      } else {
        details.open = true;
        const h = body.offsetHeight;
        body.style.overflow = "hidden";
        animateHeight(body, 0, h, EASE_OUT).then(() => { body.style.overflow = ""; });
      }
    });
  }

  /** Counts a number up (or down) to its new value; text keeps its suffix (e.g. "%"). */
  function countTo(el, to, format) {
    const from = Number(el.dataset.value);
    el.dataset.value = String(to);
    if (reducedMotion() || !Number.isFinite(from) || Math.abs(from - to) < 1e-9) { el.textContent = format(to); return; }
    const start = performance.now(), dur = durationFor((to - from) * 400);
    const step = (now) => {
      const t = Math.min(1, (now - start) / dur), k = 1 - Math.pow(1 - t, 4);
      el.textContent = format(from + (to - from) * k);
      if (t < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------ routing

  const currentPage = () => document.querySelector('.tab-btn[aria-selected="true"]')?.dataset.tab || "picks";
  function writeRoute(page = currentPage()) {
    history.replaceState(null, "", `#${state.event.id}/${state.stage.id}/${page}`);
  }
  /** Parses #event/stage/page (or a legacy #page) and opens that view, correcting unknown parts. */
  function openRoute() {
    const parts = location.hash.slice(1).split("/").filter(Boolean);
    let eventId, stageId, page;
    if (parts.length === 1 && (PAGES.includes(parts[0]) || parts[0] in LEGACY_PAGES)) page = parts[0];
    else [eventId, stageId, page] = parts;
    page = LEGACY_PAGES[page] || page;
    const event = events.find((e) => e.id === eventId) || events[0];
    if (!event.stages.some((st) => st.id === stageId)) stageId = defaultStageId(event);
    if (!PAGES.includes(page)) page = "picks";
    if (state.event !== event || !state.stage || state.stage.id !== stageId) loadStage(event.id, stageId);
    showPage(page);
  }
  function showPage(name) {
    const changed = currentPage() !== name;
    document.querySelectorAll(".tab-btn").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
    document.querySelectorAll("main > .tab").forEach((sec) => {
      sec.hidden = sec.id !== "tab-" + name;
      if (!sec.hidden && changed) { sec.classList.remove("entering"); void sec.offsetWidth; sec.classList.add("entering"); }
    });
    writeRoute(name);
    if (name === "bracket") requestAnimationFrame(App.drawFlow);
  }

  // ------------------------------------------------------------ model

  function updateModel() {
    state.model = S.buildModel(state.teams, state.settings, state.adjusts);
  }

  function renderModel(immediate) {
    App.updateModelLabels();
    App.updateRatings();
    App.renderMatchup();
    App.renderMatrix();
    App.renderScenario();
    App.renderSweep();
    App.renderBacktest();
    requestMany(immediate ? 0 : 350);
    renderStageBar();
  }

  function recompute(immediate = false, { commit = true } = {}) {
    if (!simulatable(state.stage)) return;
    updateModel();
    if (commit) {
      App.reconcileBracketPins();
      save();
    }
    renderModel(immediate);
  }

  // ------------------------------------------------------------ many scenarios

  // ------------------------------------------------------------ simulation runs, cached per moment
  //
  // One run per distinct set of fixed real results (one per timeline point, plus "now" during a round), at the
  // chosen bracket count. The headline, trend, pool, Odds page and Maximize all read the same runs, so a point
  // is simulated once and revisiting it is instant.

  const RUN_CACHE_SIZE = 8;
  const runCache = new Map(), inflight = new Map();
  /** Everything a run depends on except the fixed results. The VRS weight is not part of it: runs cover every SWEEP weight. */
  const baseKey = () => JSON.stringify([state.event.id, state.stage.id, state.settings.vrsScale, state.settings.hltvScaleMode,
    state.settings.hltvScaleManual, state.adjusts, state.many.count, state.many.seed]);
  const runKeyFor = (fixed) => baseKey() + "|" + JSON.stringify([...fixed].sort());
  const sweepKey = () => runKeyFor(activeResults());
  const cachedRun = (fixed) => runCache.get(runKeyFor(fixed)) || null;

  /** The run for a set of fixed results: from the cache, from a run already in flight, or simulated now. */
  function getRun(fixed, onProgress = null) {
    const key = runKeyFor(fixed), base = baseKey();
    if (runCache.has(key)) { const d = runCache.get(key); runCache.delete(key); runCache.set(key, d); return Promise.resolve(d); }
    if (inflight.has(key)) return inflight.get(key);
    const job = simulateSweep({ fixed, count: state.many.count, seed: state.many.seed, onProgress, isStale: () => baseKey() !== base })
      .then((data) => {
        inflight.delete(key);
        if (data) {
          runCache.set(key, data);
          while (runCache.size > RUN_CACHE_SIZE) runCache.delete(runCache.keys().next().value);
        }
        return data;
      });
    inflight.set(key, job);
    return job;
  }

  function requestMany(delay) {
    const key = sweepKey();
    if (key === state.many.pendingKey) return;
    state.many.pendingKey = key;
    clearTimeout(state.many.timer);
    if (runCache.has(key)) { state.many.token++; applyRun(runCache.get(key), key, null); return; } // already simulated: instant
    document.body.classList.add("simulating"); // numbers on screen are from the previous run until this one lands
    state.many.timer = setTimeout(runMany, delay);
  }

  function applyRun(data, key, ms) {
    const m = state.many;
    m.data = { ...data, key };
    m.running = false;
    document.body.classList.remove("simulating");
    $("run").disabled = false;
    m.status = { count: m.count, ms };
    renderStatus();
    App.renderMany();
    App.updateAllCards();
    if (App.scheduleTrend) App.scheduleTrend();
  }

  /** Simulation results behind the odds shown in the Pick'Em panel and finish table: one weight, or all weights pooled. */
  function viewData() {
    const d = state.many.data;
    if (!d) return null;
    return state.many.view === "avg" ? d.pooled : d.runs[state.many.view];
  }
  /** Simulation status line: the last finished run, or "Simulating…" while one is in progress. */
  function renderStatus() {
    const m = state.many;
    if (m.running) { $("status").textContent = t("common.simulating"); return; }
    if (!m.status) { $("status").textContent = ""; return; }
    const { count, ms } = m.status;
    $("status").textContent = ms == null ? t("status.cached", { weights: SWEEP.length, count: fmtInt(count) })
      : t("status.done", { weights: SWEEP.length, count: fmtInt(count), ms: fmtInt(ms) });
  }
  const weightLabel = (w) => (w === 0 ? t("common.hltvOnly") : w === 1 ? t("common.vrsOnly") : t("common.vrsPct", { w: w * 100 }));
  const viewLabel = () => (state.many.view === "avg" ? t("common.avgAllLong") : weightLabel(SWEEP[state.many.view]));
  /** Options of the two "Odds from" selects. */
  function renderOddsOptions() {
    for (const id of ["oddsView", "oddsViewLab"]) {
      $(id).innerHTML = `<option value="avg">${t("common.avgAll")}</option>` + SWEEP.map((w, k) => `<option value="${k}">${weightLabel(w)}</option>`).join("");
      $(id).value = String(state.many.view);
    }
  }

  function setView(view) {
    state.many.view = view;
    $("oddsView").value = $("oddsViewLab").value = String(view);
    $("rankChipLabel").textContent = view === "avg" ? t("common.blendAll") : weightLabel(SWEEP[view]);
    App.renderMany();
    App.renderPickem();
    save();
  }

  /**
   * Simulates the current stage at every SWEEP weight with the given real results fixed.
   * Resolves to { count, type, cache, runs: [{ codes, count, counts }], pooled }, or null when `isStale()` turns true.
   */
  async function simulateSweep({ fixed, count, seed, onProgress = null, isStale = () => false }) {
    const probs = SWEEP.map((w) => S.buildModel(state.teams, { ...state.settings, vrsWeight: w }, state.adjusts).prob);
    const playoffs = state.stage.type === "playoffs", n = state.teams.length;
    const play = { fixed: new Map(fixed), series: App.seriesRule(), rounds: state.stage.rounds };
    const simulate = playoffs ? S.simulateBracket : S.simulateBatch;
    const tally = playoffs ? (codes, total) => S.tallyReach(codes, total) : (codes, total) => S.tally(codes, n, total);
    const runs = SWEEP.map(() => new Uint8Array(count * n));
    const total = count * SWEEP.length;
    const CHUNK = 5000;
    let progress = 0;
    for (let k = 0; k < SWEEP.length; k++) {
      const rng = S.mulberry32(seed); // same random numbers at every weight, so differences come from the model alone
      for (let done = 0; done < count;) {
        const c = Math.min(CHUNK, count - done);
        simulate(probs[k], c, rng, runs[k], done, play);
        done += c; progress += c;
        if (onProgress) onProgress(progress / total);
        await new Promise((r) => setTimeout(r));
        if (isStale()) return null;
      }
    }
    // Interleaved so any prefix (e.g. the optimiser's sample cap) covers every weight equally.
    const pooled = new Uint8Array(total * n);
    for (let s = 0; s < count; s++) {
      for (let k = 0; k < SWEEP.length; k++) pooled.set(runs[k].subarray(s * n, (s + 1) * n), (s * SWEEP.length + k) * n);
    }
    return {
      count, cache: new Map(), type: state.stage.type,
      runs: runs.map((codes) => ({ codes, count, counts: tally(codes, count) })),
      pooled: { codes: pooled, count: total, counts: tally(pooled, total) },
    };
  }

  async function runMany() {
    const m = state.many;
    const token = ++m.token;
    const key = m.pendingKey;
    const started = performance.now();
    m.running = true;
    $("run").disabled = true;
    renderStatus();
    const data = await getRun(activeResults(), (f) => { $("progress").style.width = (100 * f) + "%"; });
    if (!data || token !== m.token) return; // superseded; the run stays cached for later
    applyRun(data, key, Math.round(performance.now() - started));
    setTimeout(() => ($("progress").style.width = "0"), 400);
  }

  // ------------------------------------------------------------ picks lock

  const todayISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const stageLocked = () => S.isLocked(state.stage, state.results.size, todayISO());
  const cardComplete = (c) => (c.picks ? S.isPlayoffCardValid(c.picks) : S.isCardValid(c.slots));
  /** Editing state of the current stage; on first view it follows editsByDefault. */
  function isEditing() {
    const id = state.stage.id, locked = stageLocked();
    if (!(id in state.editing)) state.editing[id] = S.editsByDefault(locked, state.cards.some((c) => !cardComplete(c)));
    // When the first result locks a stage, an open builder closes into the tracking view.
    if (locked && state.editOpenedUnlocked[id]) { state.editing[id] = false; state.editOpenedUnlocked[id] = false; }
    if (state.editing[id] && !locked) state.editOpenedUnlocked[id] = true;
    return state.editing[id];
  }
  const cardModeNow = () => S.cardMode(stageLocked(), App.viewingPoint(), isEditing());

  /** Start-of-stage simulations (no real results): the Picks lock point's run, used by Maximize at every viewing point. */
  const lockData = () => getRun(new Map());
  /** The lock run's data for the current odds view. */
  async function lockViewData() {
    const d = await lockData();
    return d && (state.many.view === "avg" ? d.pooled : d.runs[state.many.view]);
  }

  // ------------------------------------------------------------ view mode (logos only)

  function applyViewMode() {
    document.body.classList.toggle("hide-scores", !!state.hideScores);
    $("scoresToggle").setAttribute("aria-pressed", String(!state.hideScores));
    requestAnimationFrame(App.drawFlow);
  }
  function bindViewMode() {
    try { state.hideScores = localStorage.getItem("major-sim:hideScores") === "1"; } catch { /* ignore */ }
    $("scoresToggle").addEventListener("click", () => {
      state.hideScores = !state.hideScores;
      try { localStorage.setItem("major-sim:hideScores", state.hideScores ? "1" : "0"); } catch { /* ignore */ }
      applyViewMode();
    });
    applyViewMode();
  }

  // ------------------------------------------------------------ language

  const LANG_KEY = "major-sim:lang";
  /** The saved language, else the browser's (Portuguese browsers get pt-BR). */
  function initialLocale() {
    let saved = null;
    try { saved = localStorage.getItem(LANG_KEY); } catch { /* ignore */ }
    return saved ? I18N.resolveLocale(saved) : I18N.detectLocale(navigator.languages || [navigator.language]);
  }

  /** Fills every data-i18n, data-i18n-html, data-i18n-title, data-i18n-aria-label and data-i18n-placeholder element. */
  function applyStatic(root = document) {
    root.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
    root.querySelectorAll("[data-i18n-html]").forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
    for (const [attr, prop] of [["title", "i18nTitle"], ["aria-label", "i18nAriaLabel"], ["placeholder", "i18nPlaceholder"]]) {
      root.querySelectorAll(`[data-i18n-${attr}]`).forEach((el) => el.setAttribute(attr, t(el.dataset[prop])));
    }
  }

  function applyLocale(locale) {
    const active = I18N.setLocale(locale);
    document.documentElement.lang = active;
    $("langChipLabel").textContent = active.split("-")[0].toUpperCase();
    document.querySelectorAll("#langChip [data-lang]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.lang === active)));
    applyStatic();
  }

  function setLanguage(locale) {
    applyLocale(locale);
    try { localStorage.setItem(LANG_KEY, I18N.getLocale()); } catch { /* ignore */ }
    relocalize();
  }

  /** Redraws every view in the current language from the current state; simulations are not re-run. */
  function relocalize() {
    renderOddsOptions();
    $("rankChipLabel").textContent = state.many.view === "avg" ? t("common.blendAll") : weightLabel(SWEEP[state.many.view]);
    renderStageBar();
    renderStageTexts();
    App.renderTimeline();
    if (!simulatable(state.stage)) return;
    renderStatus();
    App.buildRatingsTable(); App.updateRatings(); App.renderAbout(); App.syncControls();
    App.renderMatchup(); App.renderMatrix(); App.renderScenario(); App.renderPickem(); App.renderBacktest(); App.renderMany();
    if (App.resultsDrawerOpen()) App.renderResultsDrawer();
  }

  /** Header chip with a pop-up menu; returns a function that closes it. */
  function bindChipMenu(chip) {
    const menu = chip.querySelector(".chip-menu"), btn = chip.querySelector("button");
    const setMenu = (open) => { menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); };
    btn.addEventListener("click", () => setMenu(menu.hidden));
    document.addEventListener("click", (e) => { if (!menu.hidden && !chip.contains(e.target)) setMenu(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) setMenu(false); });
    return () => setMenu(false);
  }

  // ------------------------------------------------------------ tabs & boot

  function bindTabs() {
    document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => showPage(b.dataset.tab)));
    $("stageBar").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-stage]"); if (!btn || btn.dataset.stage === state.stage.id) return;
      loadStage(state.event.id, btn.dataset.stage);
      writeRoute();
    });
    window.addEventListener("hashchange", openRoute);
    $("modelShortcut").addEventListener("click", () => { showPage("model"); scrollTo({ top: 0, behavior: "smooth" }); });
    bindChipMenu($("rankChip"));   // a small menu around the "Odds from" select
    const closeLang = bindChipMenu($("langChip"));
    $("langChip").addEventListener("click", (e) => {
      const b = e.target.closest("[data-lang]"); if (!b) return;
      closeLang();
      if (b.dataset.lang !== I18N.getLocale()) setLanguage(b.dataset.lang);
    });
    // Liquid refraction needs SVG filters inside backdrop-filter, which only Chromium supports.
    const chromium = !!(navigator.userAgentData && navigator.userAgentData.brands.some((b) => /Chromium/.test(b.brand)));
    document.documentElement.classList.toggle("liquid-on", chromium && CSS.supports("backdrop-filter", "url(#liquid) blur(1px)"));
  }

  function boot() {
    applyLocale(initialLocale());
    if (!events.length) { document.body.innerHTML = `<p style='padding:2rem'>${t("boot.noEvents")}</p>`; return; }
    try { events.forEach(S.validateEvent); } catch (err) { document.body.innerHTML = `<p style='padding:2rem'>${esc(err.message)}</p>`; return; }
    events.forEach(store.migrate);
    const shared = store.readShared() || {};
    Object.assign(state.settings, shared.settings || {});
    state.many.count = Math.min(MAX_PER_WEIGHT, shared.count || state.many.count);
    state.many.seed = shared.seed ?? state.many.seed;
    const select = $("eventSelect");
    if (events.length > 1) {
      select.hidden = false;
      select.innerHTML = events.map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join("");
      select.addEventListener("change", () => { loadStage(select.value); writeRoute(); });
    }
    renderOddsOptions();
    bindDetailsMotion();
    bindTabs(); App.bindTimeline(); App.bindResults(); App.bindShareCards(); App.bindModelControls(); App.bindScenarioControls(); App.bindPlayoffScenario(); App.bindManyControls(); App.bindPickem(); App.bindPlayoffCards(); bindViewMode();
    openRoute();
    if (events.length > 1) select.value = state.event.id;
  }

  Object.assign(App, { I18N, t, th, fmtNum, fmtInt, fmtDate, noticeText, stageName, defaultCardName, renderStageTexts, renderStatus, renderOddsOptions, applyStatic, setLanguage, relocalize, MAX_CARDS, cardTag, cardNameInput, cardComplete, isEditing, simulateSweep, getRun, cachedRun, lockData, lockViewData, stageLocked, cardModeNow, todayISO, reducedMotion, animateHeight, durationFor, countTo, S, N, DEFAULT_SEED, $, esc, pct, signed, events, SWEEP, MAX_PER_WEIGHT, CARD_COLORS, state, scoresHTML, teamChip, teamLogo, store, save, saveBracketDraft, computeAdjusts, ownResults, activeResults, defaultCards, defaultStageId, stageStatusOf, loadStage, renderStageBar, writeRoute, openRoute, showPage, simulatable, recompute, sweepKey, requestMany, viewData, weightLabel, viewLabel, setView, runMany, applyViewMode, bindViewMode, bindTabs, boot });
  document.addEventListener("DOMContentLoaded", boot);
})();
