/* UI core: shared state, helpers, persistence, event loading, simulation runs, view mode, tabs and boot. */
(() => {
  "use strict";

  const App = (window.App = window.App || {});

  const S = window.MajorSim;
  const N = 16;
  const DEFAULT_SEED = 20261127;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (x, d = 1) => (x * 100).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) + "%";
  const signed = (x) => (x >= 0 ? "+" : "−") + Math.abs(Math.round(x));
  const events = window.MajorEvents || [];
  const SWEEP = [0, 0.25, 0.5, 0.75, 1];   // VRS weights every simulation run covers
  const MAX_PER_WEIGHT = 200000;
  const CARD_COLORS = ["var(--accent)", "var(--warn)", "var(--good)", "#b98cff"];

  const state = {
    event: null,
    stage: null,
    teams: [],
    settings: { ...S.DEFAULT_SETTINGS },
    adjusts: [],
    model: null,
    single: { seed: DEFAULT_SEED, mode: "chalk", entry: "pin", forced: new Map(), result: null, flow: [], ribbons: [], focused: null, openRound: 1, notice: "" },
    results: new Map(),   // real results: matchKey -> winner index
    many: { count: 50000, seed: DEFAULT_SEED, token: 0, running: false, data: null, pendingKey: null, view: "avg", sort: { key: "qual", dir: -1 }, timer: 0 },
    sweepMetric: "p",
    maxGoal: "p",
    cards: [],
    target: 5,
    poolMetric: 1,
    hideScores: false,
    builderHidden: false,
    matrixFmt: "bo1",
    matchup: { a: 0, b: 1 },
    dataWarnings: [],
  };

  // ------------------------------------------------------------ shared helpers

  const scoresHTML = (i, cls = "scores") => `<span class="${cls}"><span><i>VRS</i><b class="num">${state.teams[i].vrs}</b></span><span><i>HLTV</i><b class="num">${state.teams[i].hltv}</b></span></span>`;

  function teamChip(i) {
    const t = state.teams[i];
    return `<span class="team" title="${esc(t.name)} · VRS ${t.vrs} · HLTV ${t.hltv}"><img class="logo" src="${esc(t.logo)}" alt="" decoding="async" referrerpolicy="no-referrer">` +
      `<span class="mono">${esc(t.name.slice(0, 2).toUpperCase())}</span><span class="name">${esc(t.name)}</span></span>`;
  }
  const teamLogo = (i) => {
    const t = state.teams[i];
    return `<img class="logo" src="${esc(t.logo)}" alt="" decoding="async" referrerpolicy="no-referrer"><span class="mono">${esc(t.name.slice(0, 2).toUpperCase())}</span>`;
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

  const storageKey = () => `major-sim:${state.event.id}:${state.stage.id}`;
  // Keys written by the single-stage version; read (never deleted) when the new key is empty.
  const LEGACY_KEYS = { "singapore-2026:stage-2": "major-sim:singapore-2026-stage2" };
  function save() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify({
        settings: state.settings, adjusts: state.adjusts, cards: state.cards.map((c) => ({ name: c.name, slots: c.slots })),
        target: state.target, count: state.many.count, seed: state.many.seed, results: [...state.results],
      }));
    } catch { /* storage unavailable (e.g. private mode): ignore */ }
  }
  function loadSaved() {
    try {
      const legacy = LEGACY_KEYS[`${state.event.id}:${state.stage.id}`];
      return JSON.parse(localStorage.getItem(storageKey()) || (legacy && localStorage.getItem(legacy)) || "null");
    } catch { return null; }
  }

  // ------------------------------------------------------------ event loading

  const defaultCards = (view) => view.cards.map((c) => ({ name: c.name, slots: c.slots.map((s) => [...s]) }));

  /** First Swiss stage with teams that is not finished, else the last Swiss stage with teams. */
  function defaultStageId(event) {
    const views = event.stages.map((st) => S.stageView(event, st.id)).filter((v) => v.teams && v.type === "swiss");
    const open = views.find((v) => S.stageStatus(v, v.results.size) !== "finished");
    return (open || views[views.length - 1]).id;
  }

  function loadEvent(id, stageId) {
    const event = events.find((e) => e.id === id) || events[0];
    const view = S.stageView(event, stageId || defaultStageId(event));
    if (!view.teams || view.teams.length !== N) throw new Error("This stage cannot be simulated yet.");
    state.event = event;
    state.stage = view;
    state.teams = view.teams;
    state.settings = { ...S.DEFAULT_SETTINGS };
    state.adjusts = view.teams.map((t) => t.adjust || 0);
    state.cards = defaultCards(view);
    state.single = { seed: DEFAULT_SEED, mode: "chalk", entry: "pin", forced: new Map(), result: null, flow: [], ribbons: [], focused: null, openRound: 1, notice: "" };
    state.results = new Map();
    state.many.data = null;
    state.many.pendingKey = null;
    state.matchup = { a: 0, b: 1 };

    const saved = loadSaved();
    if (saved) {
      Object.assign(state.settings, saved.settings || {});
      if (Array.isArray(saved.adjusts) && saved.adjusts.length === N) state.adjusts = saved.adjusts.map(Number);
      if (Array.isArray(saved.cards)) {
        state.cards = saved.cards.filter((c) => Array.isArray(c.slots) && c.slots.map((s) => s.length).join() === "2,6,2");
        if (!state.cards.length) state.cards = defaultCards(event);
      }
      state.target = saved.target || 5;
      if (Array.isArray(saved.results)) state.results = new Map(saved.results.map(([key, winner]) => [String(key), Number(winner)]));
      state.many.count = Math.min(MAX_PER_WEIGHT, saved.count || state.many.count);
      state.many.seed = saved.seed ?? state.many.seed;
    }

    const shipped = S.checkShippedResults(view);
    for (const [key, winner] of shipped.kept) state.results.set(key, winner);
    state.dataWarnings = shipped.warnings;
    $("eventLabel").textContent = `${event.name} · ${view.label}`;
    document.title = `${event.name} ${view.label} · Pick’Em Simulator`;
    App.renderPickem();
    App.buildRatingsTable();
    App.renderAbout();
    App.syncControls();
    recompute(true);
  }

  // ------------------------------------------------------------ model

  function recompute(immediate = false) {
    state.model = S.buildModel(state.teams, state.settings, state.adjusts);
    App.updateModelLabels();
    App.updateRatings();
    App.renderMatchup();
    App.renderMatrix();
    App.renderScenario();
    App.renderSweep();
    requestMany(immediate ? 0 : 350);
    save();
  }

  // ------------------------------------------------------------ many scenarios

  /** Everything a simulation run depends on. The VRS weight is not part of it: runs always cover every SWEEP weight. */
  const sweepKey = () => JSON.stringify([state.event.id, state.stage.id, state.settings.vrsScale, state.settings.hltvScaleMode,
    state.settings.hltvScaleManual, state.adjusts, state.many.count, state.many.seed, [...state.results].sort()]);

  function requestMany(delay) {
    const key = sweepKey();
    if (key === state.many.pendingKey) return;
    state.many.pendingKey = key;
    clearTimeout(state.many.timer);
    state.many.timer = setTimeout(runMany, delay);
  }

  /** Simulation results behind the odds shown in the Pick'Em panel and finish table: one weight, or all weights pooled. */
  function viewData() {
    const d = state.many.data;
    if (!d) return null;
    return state.many.view === "avg" ? d.pooled : d.runs[state.many.view];
  }
  const weightLabel = (w) => (w === 0 ? "HLTV only" : w === 1 ? "VRS only" : `${w * 100}% VRS`);
  const viewLabel = () => (state.many.view === "avg" ? "average of 0, 25, 50, 75 and 100% VRS" : weightLabel(SWEEP[state.many.view]));

  function setView(view) {
    state.many.view = view;
    $("oddsView").value = String(view);
    App.renderMany();
    App.renderPickem();
  }

  async function runMany() {
    const m = state.many;
    const token = ++m.token;
    const { count, seed } = m, key = m.pendingKey;
    const probs = SWEEP.map((w) => S.buildModel(state.teams, { ...state.settings, vrsWeight: w }, state.adjusts).prob);
    const play = { fixed: new Map(state.results), series: App.seriesRule() };
    const runs = SWEEP.map(() => new Uint8Array(count * N));
    const total = count * SWEEP.length;
    const started = performance.now();
    m.running = true;
    $("run").disabled = true;
    $("status").textContent = "Simulating…";
    const CHUNK = 5000;
    let progress = 0;
    for (let k = 0; k < SWEEP.length; k++) {
      const rng = S.mulberry32(seed); // same random numbers at every weight, so differences come from the model alone
      for (let done = 0; done < count;) {
        const c = Math.min(CHUNK, count - done);
        S.simulateBatch(probs[k], c, rng, runs[k], done, play);
        done += c; progress += c;
        $("progress").style.width = (100 * progress / total) + "%";
        await new Promise((r) => setTimeout(r));
        if (token !== m.token) return; // superseded by a newer run
      }
    }
    // Interleaved so any prefix (e.g. the optimiser's sample cap) covers every weight equally.
    const pooled = new Uint8Array(total * N);
    for (let s = 0; s < count; s++) {
      for (let k = 0; k < SWEEP.length; k++) pooled.set(runs[k].subarray(s * N, (s + 1) * N), (s * SWEEP.length + k) * N);
    }
    m.data = {
      key, count, cache: new Map(),
      runs: runs.map((codes) => ({ codes, count, counts: S.tally(codes, N, count) })),
      pooled: { codes: pooled, count: total, counts: S.tally(pooled, N, total) },
    };
    m.running = false;
    $("run").disabled = false;
    $("status").textContent = `${SWEEP.length} VRS weights × ${count.toLocaleString("en-US")} brackets in ${Math.round(performance.now() - started)} ms`;
    setTimeout(() => ($("progress").style.width = "0"), 400);
    App.renderMany();
    App.updateAllCards();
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

  // ------------------------------------------------------------ tabs & boot

  function bindTabs() {
    const tabs = [...document.querySelectorAll(".tab-btn")];
    const show = (name) => {
      tabs.forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
      document.querySelectorAll("main > .tab").forEach((s) => (s.hidden = s.id !== "tab-" + name));
      history.replaceState(null, "", "#" + name);
      if (name === "scenario") requestAnimationFrame(App.drawFlow);
    };
    tabs.forEach((b) => b.addEventListener("click", () => show(b.dataset.tab)));
    const initial = location.hash.slice(1);
    if (tabs.some((b) => b.dataset.tab === initial)) show(initial);
  }

  function boot() {
    if (!events.length) { document.body.innerHTML = "<p style='padding:2rem'>No event modules loaded.</p>"; return; }
    try { events.forEach(S.validateEvent); } catch (err) { document.body.innerHTML = `<p style='padding:2rem'>${esc(err.message)}</p>`; return; }
    const select = $("eventSelect");
    if (events.length > 1) {
      select.hidden = false;
      select.innerHTML = events.map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join("");
      select.addEventListener("change", () => loadEvent(select.value));
    }
    bindTabs(); App.bindModelControls(); App.bindScenarioControls(); App.bindManyControls(); App.bindPickem(); bindViewMode();
    loadEvent(events[0].id);
  }

  Object.assign(App, { S, N, DEFAULT_SEED, $, esc, pct, signed, events, SWEEP, MAX_PER_WEIGHT, CARD_COLORS, state, scoresHTML, teamChip, teamLogo, storageKey, LEGACY_KEYS, save, loadSaved, defaultCards, defaultStageId, loadEvent, recompute, sweepKey, requestMany, viewData, weightLabel, viewLabel, setView, runMany, applyViewMode, bindViewMode, bindTabs, boot });
  document.addEventListener("DOMContentLoaded", boot);
})();
