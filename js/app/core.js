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
    many: { count: 50000, seed: DEFAULT_SEED, token: 0, running: false, data: null, pendingKey: null, view: "avg", sort: { key: "qual", dir: -1 }, timer: 0, status: null, progress: null },
    sweepMetric: "p",
    maxGoal: "p",
    cards: [],
    heldCards: new Map(), // card object -> inactive keyed picks
    heldResults: [],     // canonical results outside the current real fixture path
    heldPins: [],        // canonical pins outside the current manual fixture path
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

  const scoreRankCache = new WeakMap();
  function ratingRanks(system) {
    let systems = scoreRankCache.get(state.teams);
    if (!systems) { systems = {}; scoreRankCache.set(state.teams, systems); }
    return systems[system] ??= S.rankRatingScores(state.teams, system);
  }

  function scoresHTML(i, cls = "scores") {
    if (!modelReady()) return "";
    const rows = ["vrs", "hltv"].map((system) => {
      const rank = ratingRanks(system).ranks[i];
      const label = system.toUpperCase(), score = state.teams[i][system];
      return `<span title="${th("ratings.tileRank", { system: label, rank, score })}"><i>${label}</i><span class="score-rank num">#${rank}</span><b class="num">${score}</b></span>`;
    });
    return `<span class="${cls}">${rows.join("")}</span>`;
  }

  function teamChip(i) {
    const t = state.teams[i];
    const ratings = modelReady() ? ` · VRS ${t.vrs} · HLTV ${t.hltv}` : "";
    return `<span class="team" title="${esc(t.name)}${ratings}"><img class="logo" src="${esc(t.logo)}" alt="" decoding="async" draggable="false" referrerpolicy="no-referrer">` +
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
  const stageSaves = new Map(), draftSaves = new Map();
  const scopeFor = (eventId, stageId) => JSON.stringify([eventId, stageId]);

  function readStageSave(eventId, stageId) {
    const scope = scopeFor(eventId, stageId), cached = stageSaves.get(scope);
    if (cached?.pending) return cached.data;
    const data = store.readStage(eventId, stageId);
    if (data) stageSaves.set(scope, { data });
    return data || cached?.data || {};
  }

  function writeStageSave(eventId, stageId, data) {
    const saved = store.writeStage(eventId, stageId, data);
    stageSaves.set(scopeFor(eventId, stageId), { data, pending: !saved });
    return saved;
  }

  function readDraft(eventId, stageId) {
    const scope = scopeFor(eventId, stageId), cached = draftSaves.get(scope);
    const stored = store.readBracketDraftKeys(eventId, stageId);
    if (stored === null) return { pins: cached?.pins || [], unavailable: true, unknown: cached?.unknown ?? !cached };
    if (cached?.pending) {
      // A draft we couldn't initially read may contain pins we have never projected or edited.
      const pins = cached.unknown ? S.mergeStageResults(cached.pins, stored) : cached.pins;
      draftSaves.set(scope, { pins, pending: true });
      return { pins, unavailable: true };
    }
    draftSaves.set(scope, { pins: stored });
    return { pins: stored, unavailable: false };
  }

  const canonicalPins = () => S.mergeStageResults(S.resultsToKeys(state.single.forced, state.stage.keys), state.heldPins);

  /** Persists explicit pins and retains inactive entries and failed writes by stable identity. */
  function saveBracketDraft() {
    if (!simulatable(state.stage)) return false;
    const { id, keys } = state.stage, eventId = state.event.id;
    const scope = scopeFor(eventId, id), cached = draftSaves.get(scope);
    const keyOf = fixtureKeyFor(keys);
    state.heldPins = state.heldPins.filter((pin) => !state.single.forced.has(keyOf(pin)));
    let pins = canonicalPins();
    let unknown = cached?.unknown ?? !cached;
    if (unknown || state.single.draftUnavailable) {
      const stored = store.readBracketDraftKeys(eventId, id);
      if (stored !== null && unknown) {
        pins = S.mergeStageResults(pins, stored);
        unknown = false;
        installPins(pins);
      }
    }
    const saved = store.writeBracketDraftKeys(eventId, id, pins);
    draftSaves.set(scope, { pins, pending: !saved, unknown });
    state.single.draftUnavailable = !saved;
    renderInactive();
    return saved;
  }

  /** Real results the user entered (shipped ones live in the event file). */
  const ownResults = () => new Map([...state.results].filter(([key]) => !state.shippedResults.has(key)));
  /** Real results in effect: all of them, or only rounds up to the replay point. */
  const activeResults = () => (state.replay == null ? state.results
    : new Map([...state.results].filter(([key]) => Number(key.split(":")[0]) <= state.replay)));

  let sharedUpsets = state.settings.vrsScale;

  function save() {
    if (!state.stage || !state.stage.teams) return;
    const keys = state.stage.keys;
    if (state.stageUpsets == null) sharedUpsets = state.settings.vrsScale;
    else state.stageUpsets = state.settings.vrsScale;
    store.writeShared({ settings: { ...state.settings, vrsScale: sharedUpsets }, count: state.many.count, seed: state.many.seed });
    store.writeEvent(state.event.id, { adjusts: state.eventAdjusts });
    writeStageSave(state.event.id, state.stage.id, {
      cards: S.mergeStageCards(state.cards, state.heldCards, keys), target: state.target, view: state.many.view,
      results: S.mergeStageResults(S.resultsToKeys(ownResults(), keys), state.heldResults), overrides: state.overrides,
      majorForm: !!state.majorForm, stageUpsets: state.stageUpsets,
    });
    if (!store.available) state.single.draftUnavailable = true;
    renderInactive();
  }

  /** Effective manual adjustment per team in the current stage: stage override, else event-wide value, else event file default. */
  function computeAdjusts() {
    state.manualAdjusts = S.effectiveAdjusts(state.teams, state.eventAdjusts, state.overrides);
    state.adjusts = state.majorForm
      ? S.effectiveAdjusts(state.teams, state.eventAdjusts, state.overrides, state.formRows)
      : state.manualAdjusts;
  }

  // ------------------------------------------------------------ event and stage loading

  const PAGES = ["picks", "bracket", "odds", "model", "teams"];
  const LEGACY_PAGES = { scenario: "bracket", lab: "model" };
  /** Starter cards from the event file; their "Card A"-style names follow the language they are created in. */
  const defaultCards = (view) => view.cards.map((c) => ({
    name: c.name.replace(/^Card ([A-H])$/, (_, letter) => defaultCardName(letter)),
    ...(c.picks ? { picks: [...c.picks] } : { slots: c.slots.map((s) => [...s]) }),
  }));
  const simulatable = (view) => !!view && !!view.teams && (view.type === "swiss" || view.type === "playoffs");
  const modelReady = (view = state.stage) => simulatable(view) && view.ratingReady !== false;
  const fieldSignature = (view) => JSON.stringify([view?.type, view?.keys ?? view?.teams?.map((t) => t.key),
    view?.series, view?.rounds, modelReady(view), view?.ratingsAsOf, view?.teams?.map((t) => [t.vrs, t.hltv, t.adjust])]);
  /** Stage label in the current language (event data may give { en, "pt-BR" }). */
  const stageName = (stage) => I18N.pick(stage.label);
  /** A stage view whose `label` follows the current language. */
  function localizedView(view) {
    const raw = view.label;
    return Object.defineProperty(view, "label", { get: () => I18N.pick(raw), enumerable: true, configurable: true });
  }

  const resolvedEvents = new WeakMap();
  const officialViews = new WeakMap();

  function verifiedStages(event) {
    if (!officialViews.has(event)) {
      const views = new Map(event.stages.filter((stage) => stage.officialResults)
        .map(({ id }) => [id, S.officialStageView(event, id)]));
      officialViews.set(event, views);
    }
    return officialViews.get(event);
  }

  function writeRecordedResults(event, id, saved, results) {
    const status = store.writeStageResults(event.id, id, saved, results);
    if (status !== "protected") {
      stageSaves.set(scopeFor(event.id, id), { data: { ...saved, results }, pending: status === "session" });
    }
    return status;
  }

  function setPresetResults(restore) {
    const { event, stage } = state;
    if (!verifiedStages(event).get(stage.id)) return;
    const preset = event.stages.find(({ id }) => id === stage.id).officialResults;
    const saved = readStageSave(event.id, stage.id);
    if ((saved.results?.length || state.results.size) && !window.confirm(t(restore ? "drawer.restoreConfirm" : "drawer.clearConfirm"))) return;
    if (writeRecordedResults(event, stage.id, saved, restore ? preset : []) === "protected") return;
    refreshResolvedEvent();
    App.renderTimeline();
    App.renderScenario();
    App.renderPickem();
    App.renderResultsDrawer();
    if (modelReady()) requestMany(0);
  }

  function undoFittedUpsets() {
    state.stageUpsets = null;
    state.settings.vrsScale = sharedUpsets;
  }

  function resolveEvent(event) {
    const presets = verifiedStages(event);
    const views = S.resolveEvent(event, (id) => {
      const saved = readStageSave(event.id, id);
      if (Array.isArray(saved.results) || !presets.get(id)) return saved.results;
      const results = event.stages.find((stage) => stage.id === id).officialResults;
      return writeRecordedResults(event, id, saved, results) === "protected" ? undefined : results;
    });
    resolvedEvents.set(event, views);
    return views;
  }

  function resolveStage(event, stageId) {
    return (resolvedEvents.get(event) || resolveEvent(event)).get(stageId);
  }

  /** Status of any stage from the same settled view used for qualification and routing. */
  function stageStatusOf(event, stageId) {
    const view = resolveStage(event, stageId);
    return S.stageStatus(view, view.results.size);
  }

  const heldCardPicks = (card) => state.heldCards.get(card)?.length || 0;
  const clearHeldCardPicks = (card) => state.heldCards.delete(card);

  function installCards(entries, view) {
    const playoffs = view.type === "playoffs";
    const { cards, held } = S.partitionStageCards(entries, view.keys || [], playoffs, S.QUARTERFINALS);
    state.heldCards = held;
    state.cards = cards;
    if (!simulatable(view)) return;
    if (!state.cards.length) state.cards = defaultCards(view);
    if (!state.cards.length) state.cards = [playoffs ? App.emptyPlayoffCard(defaultCardName("A"))
      : { name: defaultCardName("A"), slots: [[-1, -1], new Array(6).fill(-1), [-1, -1]] }];
    if (!playoffs) state.cards.forEach((card) => { card.slots = S.sortSwissSlots(card.slots, view.teams); });
  }

  function canonicalStageCards(stageId) {
    if (state.stage?.id === stageId && simulatable(state.stage)) {
      return S.mergeStageCards(state.cards, new Map(state.heldCards), state.stage.keys);
    }
    return readStageSave(state.event.id, stageId).cards || [];
  }

  /** Installs final keyed card lists (after the share caller's add/replace merge). */
  function installStageCards(entries) {
    const byStage = Array.isArray(entries) ? { [state.stage.id]: entries } : entries;
    const eventId = state.event.id;
    for (const [id, cards] of Object.entries(byStage)) {
      if (!resolveStage(state.event, id) || !Array.isArray(cards)) continue;
      writeStageSave(eventId, id, { ...readStageSave(eventId, id), cards });
      if (id !== state.stage.id) continue;
      installCards(cards, state.stage);
      state.activeCard = null;
      renderInactive();
      if (simulatable(state.stage)) { App.renderPickem(); App.renderScenario(); }
    }
  }

  const savedResults = (saved) => Array.isArray(saved.results) ? saved.results : [];

  function exportSavedMatchResults() {
    const event = state.event;
    return S.exportMatchResults(event, (id) => savedResults(readStageSave(event.id, id)));
  }

  function previewMatchResults(event, incoming) {
    const records = new Map(event.stages.map(({ id }) => [id, readStageSave(event.id, id)]));
    const rows = (id) => savedResults(records.get(id));
    return { records, revision: JSON.stringify(event.stages.map(({ id }) => rows(id))),
      ...S.planMatchResults(event, rows, incoming, S.resolveEvent) };
  }

  function importMatchResults(event, incoming, revision) {
    if (event !== state.event) return { status: "eventChanged" };
    const plan = previewMatchResults(event, incoming);
    if (plan.revision !== revision) return { status: "previewChanged", plan };
    const stageId = state.stage.id, page = currentPage();
    const outcomes = new Map();
    let applied = false;
    for (const [id, results] of plan.updates) {
      const saved = plan.records.get(id);
      const status = writeRecordedResults(event, id, saved, results);
      outcomes.set(id, status);
      if (status === "protected") continue;
      applied = true;
    }
    if (applied) {
      resolveEvent(event);
      loadStage(event.id, stageId);
      showPage(page);
    }
    return { status: "done", outcomes };
  }

  function fixtureKeyFor(keys) {
    const index = new Map(keys.map((key, i) => [key, i]));
    return ({ round, a, b }) => index.has(a) && index.has(b) ? S.matchKey(round, index.get(a), index.get(b)) : null;
  }

  function walkFixtures(fixed, forced = null, prob = null) {
    const { type, series, rounds } = state.stage;
    const matrix = prob || state.teams.map(() => state.teams.map(() => 0.5));
    const walk = type === "playoffs" ? (prob ? S.runBracketScenario : S.runPartialBracketScenario)
      : (prob ? S.runScenario : S.runPartialScenario);
    return walk(matrix, { fixed, forced, rounds, series, mode: "chalk" });
  }

  function installPins(entries) {
    const keys = state.stage.keys || [];
    const fieldPins = S.partitionStageResults(entries, keys).active;
    const valid = new Set(fieldPins.length ? walkFixtures(state.results, S.resultsFromKeys(fieldPins, keys), state.model?.prob)
      .trace.filter((m) => m.key != null && !m.fixed).map((m) => m.key) : []);
    const keyOf = fixtureKeyFor(keys);
    const { active, held } = S.partitionStageResults(entries, keys, (r) => valid.has(keyOf(r)));
    state.single.forced = S.resultsFromKeys(active, keys);
    state.heldPins = held;
  }

  function installResolvedResults(view) {
    state.shippedResults = new Map(view.shippedResults);
    state.results = new Map(view.results);
    state.heldResults = view.inactiveResults.slice();
    state.dataWarnings = [...view.warnings];
    if (store.newerData) state.dataWarnings.push({ code: "newerData", values: {} });
    if (simulatable(view)) state.single.openRound = (view.type === "playoffs"
      ? S.settleBracket(state.results) : walkFixtures(state.results)).openRound;
    if (view.replaced.length) state.single.notice = { key: "notice.replacedByOfficial", values: { n: view.replaced.length } };
  }

  /** After a committed real-result save, update all descendants without changing the active route. */
  function refreshResolvedEvent() {
    if (!state.event || !state.stage) return;
    const view = resolveEvent(state.event).get(state.stage.id);
    if (fieldSignature(view) !== fieldSignature(state.stage)) {
      loadStage(state.event.id, state.stage.id);
      return;
    }
    const pins = simulatable(view) ? canonicalPins() : state.heldPins;
    state.stage = localizedView({ ...view });
    installResolvedResults(view);
    installPins(pins);
    renderStageBar();
    renderStageTexts();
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
    const view = localizedView({ ...resolveStage(event, stageId) });
    if (App.resultsDrawerOpen?.() && (state.event !== event || state.stage?.id !== stageId || !simulatable(view))) App.closeResults();
    state.event = event;
    state.stage = view;
    state.teams = view.teams || [];
    state.eventAdjusts = { ...((store.readEvent(event.id) || {}).adjusts || {}) };
    state.replay = null;
    state.activeCard = null;
    state.matchup = { a: 0, b: 1 };
    state.countLast = {};
    resetRuns();
    document.body.classList.toggle("stage-unset", !simulatable(view));
    document.body.classList.toggle("stage-playoffs", view.type === "playoffs");
    document.body.classList.toggle("stage-no-odds", simulatable(view) && !modelReady(view));

    const saved = readStageSave(event.id, stageId);
    state.stageUpsets = Number.isFinite(saved.stageUpsets) ? saved.stageUpsets : null;
    state.settings.vrsScale = state.stageUpsets ?? sharedUpsets;
    const earlier = event.stages.slice(0, event.stages.findIndex(({ id }) => id === stageId));
    const official = verifiedStages(event);
    state.fitEvidence = earlier.map(({ id }) => official.get(id)).filter(Boolean).map(S.officialModelEvidence).filter(Boolean);
    const previous = earlier.at(-1);
    const prior = state.fitEvidence.find(({ id }) => id === previous?.id);
    const qualifiers = previous && official.get(previous.id)?.qualifiers;
    const fieldMatches = qualifiers?.every((key) => view.keys?.includes(key));
    state.formRows = stageId === "stage-3" && prior && fieldMatches
      ? Object.fromEntries(Object.entries(S.fitMajorForm(prior)).filter(([key]) => qualifiers.includes(key))) : null;
    state.majorForm = !!(saved.majorForm && state.formRows);
    state.upsetsSuggestion = null;
    const draft = readDraft(event.id, stageId);
    state.single = newSingle(new Map(), draft.unavailable);
    state.overrides = { ...(saved.overrides || {}) };
    state.target = saved.target || 5;
    state.many.view = Number.isInteger(saved.view) && SWEEP[saved.view] != null ? saved.view : "avg";
    computeAdjusts();
    updateModel();
    installCards(saved.cards, view);
    installResolvedResults(view);
    installPins(draft.pins);

    renderStageBar();
    renderStageTexts();
    App.renderTimeline();
    App.renderBracketHypothesis?.();
    $("oddsView").value = $("oddsViewLab").value = String(state.many.view);
    $("rankChipLabel").textContent = state.many.view === "avg" ? t("common.blendAll") : weightLabel(SWEEP[state.many.view]);
    App.renderTeams();
    if (!simulatable(view)) return;
    App.renderPickem();
    App.renderAbout();
    App.syncControls();
    if (modelReady(view)) App.renderAdjustTable();
    renderModel(true);
    if (App.resultsDrawerOpen?.()) App.renderResultsDrawer();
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
      const qualification = view.qualification;
      const source = qualification && resolveStage(event, qualification.from);
      const detail = view.teams ? t("stage.unsupported")
        : qualification?.reason === "invite-collision" ? t("stage.qualificationCollision")
        : source ? th("stage.qualificationWaiting", { stage: stageName(source), n: source.results.size, total: source.totalMatches })
        : th("stage.unsetText", { stage: view.label });
      $("stageEmpty").innerHTML = `<h2>${th("stage.unsetTitle", { stage: view.label })}</h2><p class="lede">${detail}</p>`;
    }
    renderNoOdds();
    renderInactive();
  }

  function renderNoOdds(page = currentPage()) {
    const box = $("stageNoOdds");
    if (!box) return;
    box.hidden = !simulatable(state.stage) || modelReady() || (page !== "odds" && page !== "model");
    box.textContent = t("stage.noOdds");
  }

  function renderInactive() {
    const box = $("stageInactive");
    if (!box) return;
    const n = state.heldResults.length + state.heldPins.length + state.cards.reduce((total, card) => total + heldCardPicks(card), 0);
    box.hidden = !n;
    const text = n ? t("stage.inactive", { n }) : "";
    if (box.textContent !== text) box.textContent = text;
  }

  let barEvent;
  function renderStageBar() {
    const bar = $("stageBar"), { event, stage } = state;
    $("picksHome").href = `#${event.id}/${stage.id}/picks`;
    if (barEvent !== event) {
      bar.innerHTML = event.stages.map((st) => `<button class="stage-btn" data-stage="${esc(st.id)}">
        <span class="stage-name"></span><span class="stage-badge"></span></button>`).join("");
      barEvent = event;
    }
    event.stages.forEach((st, i) => {
      const button = bar.children[i], status = stageStatusOf(event, st.id);
      button.className = `stage-btn ${status}`;
      button.setAttribute("aria-current", st.id === stage.id ? "page" : "false");
      button.firstElementChild.textContent = stageName(st);
      button.lastElementChild.textContent = t("stage.status." + status);
    });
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
    if (location.hash === "#whats-new") {
      if (!state.stage) loadStage(events[0].id);
      App.showReleaseHistory?.(true);
      return;
    }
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
  let pageRevision = 0;
  function showPage(name) {
    App.showReleaseHistory?.(false);
    const changed = currentPage() !== name;
    if (changed) {
      pageRevision++;
      App.cancelPickPlacement?.();
    }
    const tabs = $("pageTabs");
    const selected = $("page-tab-" + name);
    tabs.querySelectorAll('[role="tab"]').forEach((b) => b.setAttribute("aria-selected", String(b === selected)));
    setTabStop(selected);
    if (tabs.contains(document.activeElement)) selected.focus({ preventScroll: true });
    document.querySelectorAll("main > .tab").forEach((sec) => {
      sec.hidden = sec.id !== "tab-" + name;
      if (!sec.hidden && changed) { sec.classList.remove("entering"); void sec.offsetWidth; sec.classList.add("entering"); }
    });
    writeRoute(name);
    renderNoOdds(name);
    App.renderTimeline();
    App.hypothesis?.navigate(name);
    App.watch?.render();
    App.namedDrafts?.render();
    App.positionTabGlass?.(changed);
    if (name === "bracket") requestAnimationFrame(App.drawFlow);
    if (name === "picks" && changed && modelReady() && cardModeNow() === "tracking") {
      const revision = pageRevision, stage = state.stage;
      // Let the tab paint before looking up or refreshing tracking forecasts.
      requestAnimationFrame(() => setTimeout(() => {
        if (pageRevision === revision && state.stage === stage) App.refreshPickemTracking();
      }, 0));
    }
  }

  // ------------------------------------------------------------ model

  function updateModel() {
    state.model = modelReady() ? S.buildModel(state.teams, state.settings, state.adjusts) : null;
  }

  function renderModel(immediate) {
    App.renderScenario();
    if (!modelReady()) return;
    App.updateModelLabels();
    App.updateTeamStrengths();
    App.renderMatchup();
    App.renderMatrix();
    App.renderSweep();
    App.renderBacktest();
    requestMany(immediate ? 0 : 350);
  }

  function recompute(immediate = false, { commit = true } = {}) {
    if (!simulatable(state.stage)) return;
    updateModel();
    if (commit) {
      installPins(canonicalPins());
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
  const baseKey = () => JSON.stringify([state.event?.id, state.stage?.id, fieldSignature(state.stage), state.settings.vrsScale,
    state.settings.hltvScaleMode, state.settings.hltvScaleManual, state.adjusts, state.many.count, state.many.seed]);
  const runKeyFor = (fixed) => baseKey() + "|" + JSON.stringify([...fixed].sort());
  const sweepKey = (fixed = activeResults()) => runKeyFor(fixed);
  const cachedRun = (fixed) => (modelReady() && runCache.get(runKeyFor(fixed))) || null;

  function resetRuns() {
    const m = state.many;
    clearTimeout(m.timer);
    Object.assign(m, { timer: 0, token: m.token + 1, running: false, data: null, pendingKey: null, status: null, progress: null });
    trackingRequest = null;
    document.body.classList.remove("simulating");
    $("run").disabled = !modelReady();
    renderRunProgress();
    renderStatus();
  }

  /** The run for a set of fixed results: from the cache, from a run already in flight, or simulated now. */
  function getRun(fixed) {
    if (!modelReady()) return Promise.resolve(null);
    const base = baseKey(), key = base + "|" + JSON.stringify([...fixed].sort());
    if (runCache.has(key)) { const d = runCache.get(key); runCache.delete(key); runCache.set(key, d); return Promise.resolve(d); }
    if (inflight.has(key)) return inflight.get(key).promise;
    const job = { progress: 0 };
    const onProgress = (fraction) => {
      job.progress = fraction;
      const m = state.many;
      if (m.pendingKey !== key || m.progress == null) return;
      m.progress = fraction;
      renderRunProgress();
    };
    job.promise = simulateSweep({ fixed, count: state.many.count, seed: state.many.seed, onProgress, isStale: () => baseKey() !== base })
      .then((data) => {
        if (data) {
          runCache.set(key, data);
          while (runCache.size > RUN_CACHE_SIZE) runCache.delete(runCache.keys().next().value);
        }
        return data;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, job);
    return job.promise;
  }

  function trackingSelection() {
    const endpoints = S.trackingEndpoints({
      range: App.timelineRange?.(), point: App.viewingPoint(), completed: App.completeRounds(),
      replay: state.replay, results: state.results,
    });
    const { baseRound, endRound, live, baseline, destination } = endpoints;
    const baselineKey = baseline == null ? null : runKeyFor(baseline), destinationKey = runKeyFor(destination);
    // Raw sweeps are independent of card layout, target and the odds weight selected for display.
    return { endpoints, baselineKey, destinationKey, identity: JSON.stringify([baseRound, endRound, live, baselineKey, destinationKey]) };
  }

  let trackingRequest;
  /** Tracking renderers read only exact endpoint sweeps, scheduling cache misses on the visible Picks page. */
  function trackingContext() {
    if (!simulatable(state.stage)) return null;
    const { endpoints, baselineKey, destinationKey, identity } = trackingSelection();
    if (!modelReady()) return { ...endpoints, baselineRun: null, destinationRun: null, identity };
    const baselineRun = runCache.get(baselineKey) || null, destinationRun = runCache.get(destinationKey) || null;
    if (currentPage() === "picks") {
      if (trackingRequest?.identity !== identity) trackingRequest = { identity, pending: new Set() };
      const request = trackingRequest;
      const load = (key, fixed) => {
        if (request.pending.has(key)) return;
        request.pending.add(key);
        getRun(fixed).then((data) => {
          request.pending.delete(key);
          if (data && trackingRequest === request && modelReady() && currentPage() === "picks"
              && runCache.has(key) && trackingSelection().identity === identity && !isEditing()) App.renderPickem();
        }, (error) => {
          request.pending.delete(key);
          console.error(error);
        });
      };
      if (!destinationRun) load(destinationKey, endpoints.destination);
      if (baselineKey != null && !baselineRun) load(baselineKey, endpoints.baseline);
    }
    return { ...endpoints, baselineRun, destinationRun, identity };
  }

  function requestMany(delay) {
    if (!modelReady()) return;
    const key = sweepKey();
    if (key === state.many.pendingKey) return;
    state.many.pendingKey = key;
    clearTimeout(state.many.timer);
    if (runCache.has(key)) { state.many.token++; applyRun(runCache.get(key), key, null); return; } // already simulated: instant
    document.body.classList.add("simulating"); // numbers on screen are from the previous run until this one lands
    state.many.progress = inflight.get(key)?.progress ?? 0;
    renderRunProgress();
    state.many.timer = setTimeout(runMany, delay);
  }

  function applyRun(data, key, ms) {
    const m = state.many;
    m.data = { ...data, key };
    m.running = false;
    const settleBanner = ms != null && m.progress != null && canWaitForPaint() && !reducedMotion();
    m.progress = settleBanner ? 1 : null;
    renderRunProgress();
    document.body.classList.remove("simulating");
    $("run").disabled = false;
    m.status = { count: m.count, ms };
    renderStatus();
    App.renderMany();
    App.renderPickem();
    if (modelReady()) App.scheduleTrend?.();
    if (settleBanner) {
      const token = m.token;
      // Start fading the completed fill after the odds redraw paints.
      afterNextPaint(() => setTimeout(() => {
        if (m.token !== token || m.pendingKey !== key) return;
        m.progress = null;
        renderRunProgress();
      }, 180));
    }
  }

  const canWaitForPaint = () => typeof requestAnimationFrame === "function" && !document.hidden;
  function afterNextPaint(callback) {
    const fallback = setTimeout(() => { cancelAnimationFrame(frame); callback(); }, 100);
    const frame = requestAnimationFrame(() => { clearTimeout(fallback); setTimeout(callback); });
  }

  /** Simulation results behind the odds shown in the Pick'Em panel and finish table: one weight, or all weights pooled. */
  function viewData() {
    const d = state.many.data;
    if (!modelReady() || !d) return null;
    return state.many.view === "avg" ? d.pooled : d.runs[state.many.view];
  }
  function renderRunProgress() {
    const { progress, count } = state.many;
    $("bannerSimulation").hidden = progress == null;
    $("progress").style.width = ((progress ?? 0) * 100) + "%";
    if (progress == null) return;
    const total = count * SWEEP.length;
    const meter = $("bannerSimProgress");
    meter.value = progress;
    $("bannerSimFill").style.clipPath = `inset(0 ${(1 - progress) * 100}% 0 0)`;
    const countText = t("status.bracketProgress", { done: fmtInt(Math.round(progress * total)), total: fmtInt(total) });
    meter.ariaValueText = countText;
    $("bannerSimulation").title = countText;
    $("bannerSimPercent").textContent = pct(progress, 0);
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
    if (modelReady()) App.renderMany();
    if (simulatable(state.stage)) App.renderPickem();
    App.namedDrafts?.render();
    save();
  }

  /**
   * Simulates the current stage at every SWEEP weight with the given real results fixed.
   * Resolves to { count, type, cache, runs: [{ codes, count, counts }], pooled }, or null when `isStale()` turns true.
   */
  async function simulateSweep({ fixed, count, seed, onProgress = null, isStale = () => false }) {
    if (!modelReady()) return null;
    const probs = SWEEP.map((w) => S.buildModel(state.teams, { ...state.settings, vrsWeight: w }, state.adjusts).prob);
    const { type } = state.stage, playoffs = type === "playoffs", n = state.teams.length;
    const play = { fixed: new Map(fixed), series: App.seriesRule(), rounds: state.stage.rounds };
    const simulate = playoffs ? S.simulateBracket : S.simulateBatch;
    const tally = playoffs ? (codes, total) => S.tallyReach(codes, total) : (codes, total) => S.tally(codes, n, total);
    const runs = SWEEP.map(() => new Uint8Array(count * n));
    const total = count * SWEEP.length;
    const CHUNK = 5000;
    let progress = 0;
    // Give the header a paint before the first batch; do not wait for a frame in background tabs.
    if (canWaitForPaint()) {
      await new Promise(afterNextPaint);
      if (isStale()) return null;
    }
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
      count, cache: new Map(), type,
      runs: runs.map((codes) => ({ codes, count, counts: tally(codes, count) })),
      pooled: { codes: pooled, count: total, counts: tally(pooled, total) },
    };
  }

  async function runMany() {
    if (!modelReady()) return;
    const m = state.many;
    const token = ++m.token;
    const key = m.pendingKey;
    const started = performance.now();
    m.running = true;
    $("run").disabled = true;
    renderStatus();
    const current = () => token === m.token && key === m.pendingKey;
    let data;
    try { data = await getRun(activeResults()); }
    catch (error) { console.error(error); }
    if (!current() || key !== sweepKey()) return; // superseded; the run stays cached for later
    if (data) { applyRun(data, key, Math.round(performance.now() - started)); return; }
    m.running = false;
    m.pendingKey = m.progress = null;
    document.body.classList.remove("simulating");
    $("run").disabled = false;
    renderRunProgress();
    renderStatus();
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
    const base = baseKey(), d = await lockData();
    return d && modelReady() && base === baseKey() ? (state.many.view === "avg" ? d.pooled : d.runs[state.many.view]) : null;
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
    if (!$("newsPage").hidden) App.renderReleaseHistory?.();
    renderRunProgress();
    renderOddsOptions();
    $("rankChipLabel").textContent = state.many.view === "avg" ? t("common.blendAll") : weightLabel(SWEEP[state.many.view]);
    renderStageBar();
    renderStageTexts();
    App.renderTimeline();
    App.renderTeams({ keepView: true });
    if (!simulatable(state.stage)) return;
    renderStatus();
    App.renderAbout(); App.syncControls(); App.renderScenario(); App.renderPickem();
    if (modelReady()) {
      App.renderAdjustTable(); App.renderMatchup(); App.renderMatrix(); App.renderBacktest(); App.renderMany();
    }
    if (App.resultsDrawerOpen()) App.renderResultsDrawer();
  }

  /** Header chip with a pop-up menu; returns a function that closes it. */
  function bindChipMenu(chip) {
    const menu = chip.querySelector(".chip-menu"), btn = chip.querySelector("button");
    const setMenu = (open) => { menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); };
    btn.addEventListener("click", () => setMenu(menu.hidden));
    document.addEventListener("click", (e) => { if (!menu.hidden && !chip.contains(e.target)) setMenu(false); });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || menu.hidden) return;
      if (menu.contains(document.activeElement)) btn.focus();
      setMenu(false);
    });
    return () => setMenu(false);
  }

  function bindBackgroundPicker() {
    const chip = $("backgroundChip"), options = [...chip.querySelectorAll('input[name="background"]')];
    const key = "major-sim:background";
    let saved;
    try { saved = localStorage.getItem(key); } catch { /* ignore */ }
    const selected = options.find((option) => option.value === saved) || options.find((option) => option.defaultChecked);
    selected.checked = true;
    document.documentElement.dataset.background = selected.value;
    chip.addEventListener("change", (e) => {
      if (!options.includes(e.target) || !e.target.checked) return;
      const background = e.target.value;
      document.documentElement.dataset.background = background;
      try { localStorage.setItem(key, background); } catch { /* ignore */ }
      App.refreshGlassBackdrop?.();
    });
    bindChipMenu(chip);
  }

  // ------------------------------------------------------------ tabs & boot

  function setTabStop(target) {
    $("pageTabs").querySelectorAll('[role="tab"]').forEach((b) => { b.tabIndex = b === target ? 0 : -1; });
  }

  function bindTabs() {
    bindBackgroundPicker();
    bindChipMenu($("appMenu"));
    App.bindTabGlass?.();
    const bar = $("pageTabs");
    const tabs = [...bar.querySelectorAll('[role="tab"]')];
    tabs.forEach((b) => b.addEventListener("click", () => showPage(b.dataset.tab)));
    bar.addEventListener("keydown", (e) => {
      const i = tabs.indexOf(e.target);
      if (i < 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const last = tabs.length - 1;
      const next = { ArrowLeft: i > 0 ? i - 1 : last, ArrowRight: i < last ? i + 1 : 0, Home: 0, End: last }[e.key];
      if (!Number.isInteger(next)) return;
      e.preventDefault();
      setTabStop(tabs[next]);
      tabs[next].focus();
    });
    bar.addEventListener("focusout", (e) => {
      if (!bar.contains(e.relatedTarget)) setTabStop($("page-tab-" + currentPage()));
    });
    $("stageBar").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-stage]"); if (!btn || btn.dataset.stage === state.stage.id) return;
      loadStage(state.event.id, btn.dataset.stage);
      writeRoute();
    });
    window.addEventListener("hashchange", openRoute);
    bindChipMenu($("rankChip"));   // a small menu around the "Odds from" select
    const closeLang = bindChipMenu($("langChip"));
    $("langChip").addEventListener("click", (e) => {
      const b = e.target.closest("[data-lang]"); if (!b) return;
      closeLang();
      if (b.dataset.lang !== I18N.getLocale()) setLanguage(b.dataset.lang);
    });
    App.bindHeaderGlass?.();
  }

  function boot() {
    applyLocale(initialLocale());
    if (!events.length) { document.body.innerHTML = `<p style='padding:2rem'>${t("boot.noEvents")}</p>`; return; }
    try { events.forEach(S.validateEvent); } catch (err) { document.body.innerHTML = `<p style='padding:2rem'>${esc(err.message)}</p>`; return; }
    events.forEach(store.migrate);
    const shared = store.readShared() || {};
    Object.assign(state.settings, shared.settings || {});
    sharedUpsets = state.settings.vrsScale;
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
    bindTabs(); App.bindTimeline(); App.bindResults(); App.bindShareCards(); App.bindShareResults(); App.bindModelControls(); App.bindScenarioControls(); App.bindPlayoffScenario(); App.bindManyControls(); App.bindPickem(); App.bindPlayoffCards(); bindViewMode();
    App.bindPicksImage();
    App.bindTeams();
    openRoute();
    App.bindReleaseHistory?.();
    if (events.length > 1) select.value = state.event.id;
  }

  Object.assign(App, { I18N, t, th, fmtNum, fmtInt, fmtDate, noticeText, stageName, defaultCardName, renderStageTexts, renderStatus, renderOddsOptions, applyStatic, setLanguage, relocalize, MAX_CARDS, cardTag, cardNameInput, cardComplete, isEditing, simulateSweep, getRun, cachedRun, trackingContext, lockData, lockViewData, stageLocked, cardModeNow, todayISO, reducedMotion, animateHeight, durationFor, countTo, S, N, DEFAULT_SEED, $, esc, pct, signed, events, SWEEP, MAX_PER_WEIGHT, CARD_COLORS, state, scoresHTML, ratingRanks, teamChip, teamLogo, store, save, saveBracketDraft, canonicalPins, installPins, computeAdjusts, ownResults, activeResults, defaultCards, defaultStageId, stageStatusOf, loadStage, renderStageBar, writeRoute, openRoute, showPage, simulatable, modelReady, resolveStage, refreshResolvedEvent, heldCardPicks, clearHeldCardPicks, canonicalStageCards, installStageCards, recompute, sweepKey, requestMany, viewData, weightLabel, viewLabel, setView, runMany, applyViewMode, bindViewMode, bindTabs, boot });
  Object.assign(App, { currentPage, exportSavedMatchResults, previewMatchResults, importMatchResults, setPresetResults, undoFittedUpsets,
    hasOfficialPreset: () => !!verifiedStages(state.event).get(state.stage.id) });
  document.addEventListener("DOMContentLoaded", boot);
})();
