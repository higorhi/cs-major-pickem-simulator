/* UI for the CS2 Major Pick'Em simulator. Logic lives in engine.js / model.js / picks.js. */
(() => {
  "use strict";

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
    renderPickem();
    buildRatingsTable();
    renderAbout();
    syncControls();
    recompute(true);
  }

  // ------------------------------------------------------------ model

  function recompute(immediate = false) {
    state.model = S.buildModel(state.teams, state.settings, state.adjusts);
    updateModelLabels();
    updateRatings();
    renderMatchup();
    renderMatrix();
    renderScenario();
    renderSweep();
    requestMany(immediate ? 0 : 350);
    save();
  }

  function syncControls() {
    const s = state.settings;
    $("weight").value = $("scenarioWeight").value = Math.round(s.vrsWeight * 100);
    $("vrsScale").value = $("upsets").value = s.vrsScale;
    $("hltvManual").value = s.hltvScaleManual;
    $("gValue").textContent = S.GLICKO_G.toFixed(3);
    $("count").value = state.many.count;
    $("seed").value = state.many.seed;
    $("target").value = state.target;
    updateModelLabels();
  }

  function updateModelLabels() {
    const s = state.settings, w = Math.round(s.vrsWeight * 100);
    $("weightReadout").textContent = `${w}% VRS · ${100 - w}% HLTV`;
    $("scenarioWeightReadout").textContent = w === 0 ? "HLTV only" : w === 100 ? "VRS only" : `${w}% VRS`;
    document.querySelectorAll("#weightPresets button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.w === w)));
    document.querySelectorAll("#hltvMode button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === s.hltvScaleMode)));
    $("hltvManual").disabled = s.hltvScaleMode !== "manual";
    document.querySelectorAll("#countPresets button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.count === state.many.count)));
    const gap100 = S.logistic(100 * Math.LN10 * S.GLICKO_G / s.vrsScale);
    $("upsetsReadout").textContent = s.vrsScale === 400 ? "Valve’s calibration" : s.vrsScale < 400 ? "Fewer upsets than Valve" : "More upsets than Valve";
    let fav = 0;
    SWEEP.forEach((w) => {
      const prob = S.buildModel(state.teams, { ...s, vrsWeight: w }, state.adjusts).prob;
      for (let i = 0; i < N / 2; i++) fav += Math.max(prob[i][i + N / 2], prob[i + N / 2][i]);
    });
    fav /= SWEEP.length * N / 2;
    $("upsetsExample").innerHTML = `A 100-point VRS gap gives the favorite <b>${pct(gap100, 0)}</b>. The average round-1 favorite wins <b>${pct(fav, 0)}</b> of Bo1s. ` +
      `Valve’s default (marked) was fitted on all matches, including lopsided tier-2 games; Major fields are closer, so a bit toward Chaos is reasonable.`;
    const auto = S.calibrateHltvScale(state.teams, s);
    const r = S.vrsHltvCorrelation(state.teams);
    $("hltvNote").textContent = s.hltvScaleMode === "auto"
      ? `Auto = ${auto.toFixed(2)}, fitted so HLTV matches VRS across the field (VRS–HLTV correlation r = ${r.toFixed(2)}).`
      : `Manual value. Auto would give ${auto.toFixed(2)} (VRS–HLTV correlation r = ${r.toFixed(2)}).`;
  }

  function bindModelControls() {
    ["weight", "scenarioWeight"].forEach((id) => $(id).addEventListener("input", (e) => {
      state.settings.vrsWeight = +e.target.value / 100; syncControls(); recompute();
    }));
    $("weightPresets").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state.settings.vrsWeight = +b.dataset.w / 100; syncControls(); recompute();
    });
    $("upsets").addEventListener("input", (e) => { state.settings.vrsScale = +e.target.value; syncControls(); recompute(); });
    $("vrsScale").addEventListener("change", (e) => {
      const v = +e.target.value;
      if (v >= 100 && v <= 1500) { state.settings.vrsScale = v; syncControls(); recompute(); } else e.target.value = state.settings.vrsScale;
    });
    $("hltvMode").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state.settings.hltvScaleMode = b.dataset.mode; updateModelLabels(); recompute();
    });
    $("hltvManual").addEventListener("change", (e) => {
      const v = +e.target.value;
      if (v >= 0.1 && v <= 2) { state.settings.hltvScaleManual = v; recompute(); } else e.target.value = state.settings.hltvScaleManual;
    });
    $("resetModel").addEventListener("click", () => {
      state.settings = { ...S.DEFAULT_SETTINGS };
      state.adjusts = state.teams.map((t) => t.adjust || 0);
      state.teams.forEach((_, i) => { $("adj" + i).value = state.adjusts[i]; });
      syncControls(); recompute();
    });
    $("ratingsTable").addEventListener("change", (e) => {
      if (!e.target.classList.contains("adj")) return;
      const i = +e.target.dataset.team, v = +e.target.value;
      if (Number.isFinite(v) && v >= -600 && v <= 600) { state.adjusts[i] = v; recompute(); } else e.target.value = state.adjusts[i];
    });
    $("matrixFormat").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state.matrixFmt = b.dataset.fmt;
      document.querySelectorAll("#matrixFormat button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderMatrix();
    });
    const pop = $("biasPop"), box = $("biasBox"), popBtn = pop.querySelector("button");
    const setPop = (open) => { box.hidden = !open; popBtn.setAttribute("aria-expanded", String(open)); };
    popBtn.addEventListener("click", () => setPop(box.hidden));
    document.addEventListener("click", (e) => { if (!box.hidden && !pop.contains(e.target) && !e.target.closest("[data-open-bias]")) setPop(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !box.hidden) { setPop(false); popBtn.focus(); } });
    document.addEventListener("click", (e) => {
      if (e.target.closest("[data-open-bias]")) {
        if (state.builderHidden) { state.builderHidden = false; applyBuilderState(); }
        $("sweep").scrollIntoView({ behavior: "smooth", block: "start" });
        setPop(true);
      }
      const sc = e.target.closest("[data-scroll]");
      if (sc) $(sc.dataset.scroll).scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("tab-lab").addEventListener("click", (e) => {
      const btn = e.target.closest(".logobtn"); if (!btn) return;
      const t = +btn.dataset.team, mu = state.matchup;
      if (btn.dataset.side === "a") { if (t === mu.b) mu.b = mu.a; mu.a = t; } else { if (t === mu.a) mu.a = mu.b; mu.b = t; }
      renderMatchup();
    });
  }

  // ------------------------------------------------------------ model tab views

  function buildRatingsTable() {
    $("ratingsTable").innerHTML = `<thead><tr><th>#</th><th>Team</th><th>VRS</th><th>HLTV</th>
      <th title="VRS signal in Elo points vs field average">VRS signal</th><th title="HLTV signal in Elo points vs field average">HLTV signal</th>
      <th title="Elo points added on top of either ranking, at every weight">Manual</th></tr></thead><tbody>` +
      state.teams.map((t, i) => `<tr><td class="seed num">${i + 1}</td><td>${teamChip(i)}</td><td class="num">${t.vrs}</td><td class="num">${t.hltv}</td>
        <td class="num" id="rv${i}"></td><td class="num" id="rh${i}"></td>
        <td><input class="adj num" id="adj${i}" data-team="${i}" type="number" min="-600" max="600" step="1" value="${state.adjusts[i]}" aria-label="Manual Elo adjustment for ${esc(t.name)}"></td></tr>`).join("") + "</tbody>";
  }

  function updateRatings() {
    const m = state.model;
    state.teams.forEach((_, i) => {
      $("rv" + i).textContent = signed(S.natsToElo(m.vrsNats[i]));
      $("rh" + i).textContent = signed(S.natsToElo(m.hltvNats[i]));
      $("adj" + i).value = state.adjusts[i];
    });
  }

  function renderMatchup() {
    const { a, b } = state.matchup, m = state.model;
    const grid = (side, chosen, other) => state.teams.map((t, i) => `<button class="logobtn ${i === chosen ? "sel" : ""} ${i === other ? "taken" : ""}" data-side="${side}" data-team="${i}"
      aria-pressed="${i === chosen}" title="${esc(t.name)} · VRS ${t.vrs} · HLTV ${t.hltv}" aria-label="${esc(t.name)}">${teamLogo(i)}</button>`).join("");
    $("gridA").innerHTML = grid("a", a, b);
    $("gridB").innerHTML = grid("b", b, a);
    const ta = state.teams[a], tb = state.teams[b];
    $("matchupHead").innerHTML = `<div class="side a"><span class="biglogo">${teamLogo(a)}</span><b>${esc(ta.name)}</b><small class="muted num">VRS ${ta.vrs} · HLTV ${ta.hltv}</small></div>
      <span class="vs">vs</span>
      <div class="side b"><span class="biglogo">${teamLogo(b)}</span><b>${esc(tb.name)}</b><small class="muted num">VRS ${tb.vrs} · HLTV ${tb.hltv}</small></div>`;
    const rows = [
      ["VRS only (Bo1)", S.pairProb(m.vrsNats, a, b)],
      ["HLTV only (Bo1)", S.pairProb(m.hltvNats, a, b)],
      ["Blend + manual (Bo1)", m.prob[a][b]],
      ["Blend + manual (Bo3)", S.seriesProb(m.prob[a][b])],
    ];
    $("matchupRows").innerHTML = rows.map(([label, p]) => `<div class="prob-row"><span class="lbl">${label}</span>
      <div class="probbar" role="img" aria-label="${esc(ta.name)} ${pct(p, 0)}, ${esc(tb.name)} ${pct(1 - p, 0)}">
      <span class="a num" style="width:${(p * 100).toFixed(1)}%">${pct(p, 0)}</span><span class="b num">${pct(1 - p, 0)}</span></div></div>`).join("");
  }

  function renderMatrix() {
    const m = state.model, bo3 = state.matrixFmt === "bo3";
    const head = state.teams.map((t, i) => `<th title="${esc(t.name)}">${teamLogo(i)}</th>`).join("");
    const body = state.teams.map((t, a) => `<tr><th class="rowh" scope="row">${teamChip(a)}</th>` +
      state.teams.map((_, b) => {
        if (a === b) return `<td class="self">–</td>`;
        const p = bo3 ? S.seriesProb(m.prob[a][b]) : m.prob[a][b];
        return `<td class="num heat ${p >= 0.5 ? "good" : "bad"}" style="--v:${Math.min(1, Math.abs(p - 0.5) * 2).toFixed(2)}" title="${esc(t.name)} beats ${esc(state.teams[b].name)}: ${pct(p)}">${Math.round(p * 100)}</td>`;
      }).join("") + "</tr>").join("");
    $("matrix").innerHTML = `<thead><tr><th class="rowh"></th>${head}</tr></thead><tbody>${body}</tbody>`;
  }

  function renderAbout() {
    const sources = (state.stage.sources || []).map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(" · ");
    const asOf = state.stage.ratingsAsOf || {};
    $("about").innerHTML = `
      <h2>How the simulation works</h2>
      <ul>
        <li><b>Rating → win chance.</b> Each team gets a strength in log-odds: <code>w · VRS signal + (1 − w) · HLTV signal + manual</code>. A team beats another in one map with probability <code>1 / (1 + e^(Δstrength))</code>.</li>
        <li><b>VRS signal.</b> Valve’s own expected-score formula, <code>1 / (1 + 10^(g·Δ / −400))</code> with <code>g ≈ ${S.GLICKO_G.toFixed(3)}</code> (fixed RD = 75). A 400-point gap is ≈ 90%, a 100-point gap ≈ 64%.</li>
        <li><b>HLTV signal.</b> HLTV does not publish a probability model, so we use <code>scale · ln(points)</code>. The scale is calibrated by regressing VRS on ln(HLTV points) across the field so both signals sit on the same scale, which keeps the weight slider honest.</li>
        <li><b>Best-of-3.</b> Elimination and advancement matches use <code>p²(3 − 2p)</code>, assuming independent maps with the same win chance.</li>
        <li><b>Swiss pairing.</b> Round 1 is seed i vs seed i+8. Inside a record group teams are ordered by Buchholz (opponents’ wins − losses), then initial seed. Rounds 2–3: highest seed vs lowest available non-rematch. Rounds 4–5: first row of Valve’s priority table without a rematch.</li>
      </ul>
      <h2>What was checked in this version</h2>
      <ul>
        <li><span class="chip ok">Verified</span>Format rules match Valve’s Major supplemental rulebook: 3 wins / 3 losses, Bo3 for elimination and advancement, round-1 pairings, priority table, Buchholz and seed tie-breaks. Automated tests confirm no rematches, round sizes of 8-8-8-6-3 and finish counts of 2/3/3/3/3/2 in every simulated bracket.</li>
        <li><span class="chip fix">Fixed</span>The earlier version converted VRS with a divisor of 560, which understated VRS gaps by ~27% (a 400-point gap gave ~84% instead of Valve’s ~90%). Combined with the HLTV term, a “50% VRS” setting behaved more like 45% VRS / 55% HLTV. VRS now uses Valve’s Glicko formula and the HLTV scale is calibrated to match.</li>
        <li><span class="chip fix">Fixed</span>Finishes are now tracked in full (3–0, 3–1, 3–2, 2–3, 1–3, 0–3) and the random generator is a proper seeded PRNG; single-bracket results are stable when you pin another match.</li>
        <li><span class="chip assume">Assumption</span>A VRS/HLTV win chance applies to one map and to Bo1 matches alike. Map vetoes, side picks, form, roster changes and rating uncertainty are not modelled. If upsets look too rare, move the Upsets slider toward Chaos.</li>
        <li><span class="chip assume">Assumption</span>Rematch edge cases: if every pairing option contains a rematch, the option with the fewest rematches is used (the rulebook does not specify this).</li>
      </ul>
      <p class="note">Ratings: VRS as of ${esc(asOf.vrs || "n/a")}, HLTV as of ${esc(asOf.hltv || "n/a")}. Sources: ${sources}</p>`;
  }

  // ------------------------------------------------------------ real results

  const seriesRule = () => state.stage.series;

  /** Drops real results whose pairing is no longer settled; returns how many were removed. */
  function settleResults() {
    const { kept, removed, openRound } = S.settleFixed(state.teams.map(() => state.teams.map(() => 0.5)), state.results, seriesRule());
    state.results = kept;
    state.single.openRound = openRound;
    return removed;
  }

  /** Real W-L per team from the settled real results. */
  function realRecords() {
    const wins = new Array(N).fill(0), losses = new Array(N).fill(0);
    for (const [key, winner] of state.results) {
      const [, a, b] = key.split(":").map(Number);
      wins[winner]++; losses[winner === a ? b : a]++;
    }
    return { wins, losses };
  }

  function setRealResult(key, team) {
    if (state.results.get(key) === team) state.results.delete(key); else state.results.set(key, team);
    state.single.forced.delete(key);
    const removed = settleResults();
    state.single.notice = removed ? `Cleared ${removed} later real ${removed === 1 ? "result" : "results"} whose pairing no longer exists.` : "";
    save();
    renderScenario();
    renderPickem();
    requestMany(0);
  }

  // ------------------------------------------------------------ scenario (single bracket)

  function cardBadgesFor(team, finish) {
    return state.cards.map((card) => {
      const slot = card.slots.findIndex((teams) => teams.includes(team));
      if (slot < 0) return "";
      const ok = S.SLOT_HIT[slot][finish[team]] === 1;
      return `<span class="pickbadge ${ok ? "ok" : "no"}" title="${esc(card.name)}: picked for ${S.SLOT_LABELS[slot]} (${ok ? "correct" : "wrong"})">${esc(card.name.slice(-1))}</span>`;
    }).join("");
  }

  function renderScenario() {
    const s = state.single;
    let res;
    for (let guard = 0; guard < 10; guard++) {
      res = S.runScenario(state.model.prob, { seed: s.seed, forced: s.forced, fixed: state.results, series: seriesRule(), mode: s.mode });
      const active = new Set(res.trace.map((m) => m.key));
      let pruned = false;
      for (const key of [...s.forced.keys()]) if (!active.has(key) || state.results.has(key)) { s.forced.delete(key); pruned = true; }
      if (!pruned) break;
    }
    s.result = res;
    const { trace, finish } = res;
    const realMode = s.entry === "real";
    settleResults();

    const rounds = [1, 2, 3, 4, 5].map((round) => {
      const matches = trace.filter((m) => m.round === round);
      const records = [...new Set(matches.map((m) => m.record))];
      return `<div class="round"><h3>Round ${round}</h3><div class="groups">${records.map((record) => {
        const inGroup = matches.filter((m) => m.record === record);
        return `<div class="group"><h4>${record}<small class="${inGroup[0].bo3 ? "bo3" : ""}">BO${inGroup[0].bo}</small></h4>${inGroup.map(({ a, b, key, winner, chance, fixed }) =>
          `<div class="match ${fixed ? "is-real" : ""}">${[a, b].map((i) => {
            const own = i === a ? chance : 1 - chance;
            const pinned = !fixed && s.forced.get(key) === i;
            const name = esc(state.teams[i].name);
            const unsettled = realMode && round > s.openRound;
            const title = realMode
              ? (unsettled ? `Round ${round} pairings depend on earlier results; enter round ${s.openRound} first`
                : fixed && winner === i ? `Remove the real result (${name} won)` : `Mark ${name} as the real winner`)
              : (fixed ? `Real result: ${esc(state.teams[winner].name)} won. Switch to “Enter real results” to change it`
                : `Click to ${pinned ? "unpin" : "pin"} a what-if win for ${name}`);
            const cls = [pinned ? "locked" : "", fixed ? (winner === i ? "real" : "real-lost") : "", !fixed && winner === i && own < 0.5 ? "upset" : "", unsettled ? "unsettled" : ""].join(" ");
            return `<button data-key="${key}" data-team="${i}" data-round="${round}" class="${cls}"
              aria-pressed="${winner === i}" title="${title}">
              ${teamChip(i)}<span class="odds">${fixed ? (winner === i ? '<span class="realmark" aria-label="Real result">✓</span>' : "") : pct(own, 0)}${pinned ? '<span class="lock" aria-label="Pinned result">◇</span>' : ""}</span>${scoresHTML(i)}</button>`;
          }).join("")}</div>`).join("")}</div>`;
      }).join("")}</div></div>`;
    }).join("");

    const byFinish = S.FINISHES.map(() => []);
    finish.forEach((code, team) => byFinish[code].push(team));
    const results = `<div class="round"><h3>Result</h3><div class="groups">${S.FINISHES.map((label, code) =>
      `<div class="group ${code < 3 ? "qualified" : "eliminated"}"><h4>${label}<small>${code < 3 ? "QUALIFIED" : "OUT"}</small></h4><div class="eps">${byFinish[code].map((i) =>
        `<div class="endpoint" tabindex="0" data-team="${i}" data-round="6">${teamChip(i)}${scoresHTML(i)}<span class="pickbadges">${cardBadgesFor(i, finish)}</span></div>`).join("")}</div></div>`).join("")}</div></div>`;

    const bracket = $("bracket");
    bracket.innerHTML = rounds + results;
    bracket.classList.remove("tracing");
    s.focused = null;
    s.flow = state.teams.flatMap((_, team) => {
      const route = [...bracket.querySelectorAll(`[data-team="${team}"]`)];
      return route.slice(0, -1).map((from, i) => ({
        team, from, to: route[i + 1], win: trace.find((m) => m.key === from.dataset.key).winner === team,
      }));
    });
    // Aggregate individual team moves into group-to-group ribbons.
    const ribbons = [];
    for (const { from, to, win } of s.flow) {
      const g1 = from.closest(".group"), g2 = to.closest(".group");
      const found = ribbons.find((r) => r.from === g1 && r.to === g2 && r.win === win);
      if (found) found.count++; else ribbons.push({ from: g1, to: g2, win, count: 1 });
    }
    s.ribbons = ribbons;
    drawFlow();

    $("scenarioSeed").textContent = s.mode === "chalk"
      ? "Every match goes to the team the model favors (the highest win chance shown)."
      : `Each match is a weighted coin flip using the win chances shown. Draw #${s.seed}.`;
    $("modeRandom").setAttribute("aria-pressed", String(s.mode === "random"));
    $("modeChalk").setAttribute("aria-pressed", String(s.mode === "chalk"));
    $("reroll").textContent = s.mode === "random" ? "Roll another draw" : "Roll a sampled draw";
    document.querySelectorAll("#entryMode button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.entry === s.entry)));
    $("bracket").classList.toggle("real-entry", realMode);
    const n = state.results.size;
    const progress = n ? `${n} of 33 matches are real results${s.openRound <= 5 ? ` · round ${s.openRound} in progress` : " · stage complete"}.` : "No real results yet.";
    $("resultsNote").textContent = [progress, realMode ? `Click a team in round ${Math.min(s.openRound, 5)} or earlier to mark the real winner.` : "", s.notice].filter(Boolean).join(" ");
    $("dataWarnings").hidden = !state.dataWarnings.length;
    $("dataWarnings").innerHTML = state.dataWarnings.map((w) => `<div>⚠ ${esc(w)}</div>`).join("");
    $("clearReal").hidden = !n;
    document.querySelectorAll(".scen-score").forEach((el) => { el.textContent = scenarioScore(state.cards[+el.dataset.card]); });
  }

  /** One wide arrow between two record groups; its width grows with the number of teams that make the move. */
  function drawRibbon(ctx, x1, y1, x2, y2, width, rgb) {
    const half = width / 2, headHalf = half + 6;
    const head = Math.max(8, Math.min(16, (x2 - x1) * 0.3));
    const bodyEnd = x2 - head, mid = (x1 + bodyEnd) / 2;
    const gradient = ctx.createLinearGradient(x1, 0, x2, 0);
    gradient.addColorStop(0, `rgba(${rgb},.10)`);
    gradient.addColorStop(1, `rgba(${rgb},.42)`);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(x1, y1 - half);
    ctx.bezierCurveTo(mid, y1 - half, mid, y2 - half, bodyEnd, y2 - half);
    ctx.lineTo(bodyEnd, y2 - headHalf);
    ctx.lineTo(x2, y2);
    ctx.lineTo(bodyEnd, y2 + headHalf);
    ctx.lineTo(bodyEnd, y2 + half);
    ctx.bezierCurveTo(mid, y2 + half, mid, y1 + half, x1, y1 + half);
    ctx.closePath();
    ctx.fill();
  }

  function drawFlow() {
    const board = $("board"), canvas = $("flow");
    const bounds = board.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const density = window.devicePixelRatio || 1;
    canvas.width = Math.round(bounds.width * density);
    canvas.height = Math.round(bounds.height * density);
    const ctx = canvas.getContext("2d");
    ctx.scale(density, density);
    const focused = state.single.focused;

    // Default view: one wide arrow per record-to-record move (e.g. 0–0 → 1–0).
    ctx.globalAlpha = focused === null ? 1 : 0.07;
    for (const { from, to, win, count } of state.single.ribbons) {
      const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      const toResult = to.classList.contains("qualified") || to.classList.contains("eliminated");
      // Winners leave through the upper part of a group, losers through the lower part (and vice versa on arrival).
      const x1 = a.right - bounds.left, y1 = a.top + a.height * (win ? 0.3 : 0.7) - bounds.top;
      const x2 = b.left - bounds.left - 1, y2 = b.top + b.height * (toResult ? 0.5 : win ? 0.7 : 0.3) - bounds.top;
      drawRibbon(ctx, x1, y1, x2, y2, 5 + count * 1.9, win ? "53,201,138" : "240,104,122");
    }

    // Highlighted team: its own path through the matches.
    if (focused === null) return;
    ctx.globalAlpha = 0.98;
    for (const { team, from, to, win } of state.single.flow) {
      if (team !== focused) continue;
      const a = (from.closest(".match") ?? from).getBoundingClientRect();
      const b = (to.closest(".match") ?? to).getBoundingClientRect();
      const x1 = a.right - bounds.left, y1 = a.top + a.height / 2 - bounds.top;
      const x2 = b.left - bounds.left, y2 = b.top + b.height / 2 - bounds.top;
      const mid = (x1 + x2) / 2;
      ctx.strokeStyle = ctx.fillStyle = win ? "#35c98a" : "#f0687a";
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.bezierCurveTo(mid, y1, mid, y2, x2 - 2, y2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x2 - 1, y2); ctx.lineTo(x2 - 8, y2 - 4.5); ctx.lineTo(x2 - 8, y2 + 4.5); ctx.fill();
    }
  }

  function highlightTeam(team) {
    if (team === state.single.focused) return;
    state.single.focused = team;
    $("bracket").classList.toggle("tracing", team !== null);
    $("bracket").querySelectorAll("[data-team]").forEach((el) => el.classList.toggle("traced", team !== null && +el.dataset.team === team));
    drawFlow();
  }

  function bindScenarioControls() {
    const b = $("bracket");
    b.addEventListener("pointerover", (e) => { const el = e.target.closest("[data-team]"); highlightTeam(el ? +el.dataset.team : null); });
    b.addEventListener("pointerleave", () => highlightTeam(null));
    b.addEventListener("focusin", (e) => { if (e.target.dataset.team !== undefined) highlightTeam(+e.target.dataset.team); });
    b.addEventListener("focusout", (e) => { if (!e.relatedTarget?.matches?.("[data-team]")) highlightTeam(null); });
    b.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-key]"); if (!btn) return;
      const { key, team } = btn.dataset, f = state.single.forced;
      if (state.single.entry === "real") {
        if (+btn.dataset.round > state.single.openRound) return;
        setRealResult(key, +team);
      } else {
        if (state.results.has(key)) return;
        if (f.get(key) === +team) f.delete(key); else f.set(key, +team);
        state.single.notice = "";
        renderScenario();
      }
      [...b.querySelectorAll("button")].find((x) => x.dataset.key === key && x.dataset.team === team)?.focus();
    });
    new ResizeObserver(drawFlow).observe($("board"));
    const roll = () => { state.single.seed = Math.floor(Math.random() * 4294967296) >>> 0; state.single.mode = "random"; state.single.forced.clear(); renderScenario(); };
    $("reroll").addEventListener("click", roll);
    $("clearPins").addEventListener("click", () => { state.single.forced.clear(); renderScenario(); });
    $("modeRandom").addEventListener("click", () => { if (state.single.mode !== "random") roll(); });
    $("modeChalk").addEventListener("click", () => { state.single.mode = "chalk"; renderScenario(); });
    $("entryMode").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-entry]"); if (!btn) return;
      state.single.entry = btn.dataset.entry; state.single.notice = ""; renderScenario();
    });
    $("clearReal").addEventListener("click", () => {
      if (!confirm(`Remove all ${state.results.size} real results for this stage?`)) return;
      state.results.clear(); state.single.notice = ""; save(); renderScenario(); renderPickem(); requestMany(0);
    });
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
    renderMany();
    renderPickem();
  }

  async function runMany() {
    const m = state.many;
    const token = ++m.token;
    const { count, seed } = m, key = m.pendingKey;
    const probs = SWEEP.map((w) => S.buildModel(state.teams, { ...state.settings, vrsWeight: w }, state.adjusts).prob);
    const play = { fixed: new Map(state.results), series: seriesRule() };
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
    renderMany();
    updateAllCards();
  }

  function teamRows() {
    const { counts, count } = viewData();
    return state.teams.map((t, i) => {
      const f = counts[i].map((c) => c / count);
      return { i, seed: i + 1, name: t.name, f, qual: f[0] + f[1] + f[2] };
    });
  }

  function renderMany() {
    if (!state.many.data) return;
    $("finishView").textContent = viewLabel();
    const rows = teamRows();
    const { key, dir } = state.many.sort;
    const val = (r) => (key === "seed" ? r.seed : key === "name" ? r.name : key === "qual" ? r.qual : r.f[+key.slice(1)]);
    const sorted = [...rows].sort((a, b) => {
      const x = val(a), y = val(b);
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir || a.seed - b.seed;
    });
    const colMax = S.FINISHES.map((_, c) => Math.max(...rows.map((r) => r.f[c])) || 1);

    const cols = [["seed", "#"], ["name", "Team"], ...S.FINISHES.map((l, c) => ["f" + c, l]), ["qual", "Qualify"]];
    const head = cols.map(([k, label]) => `<th scope="col" aria-sort="${k === key ? (dir > 0 ? "ascending" : "descending") : "none"}">
      <button data-sort="${k}">${label}${k === key ? (dir > 0 ? " ▲" : " ▼") : ""}</button></th>`).join("") + "<th>Most likely</th>";
    const body = sorted.map((r, pos) => {
      const best = r.f.indexOf(Math.max(...r.f));
      const cut = key === "qual" && dir < 0 && pos === 7 ? "cut" : "";
      const cells = r.f.map((p, c) => p < 0.0005
        ? `<td class="heat zero num">–</td>`
        : `<td class="heat num ${c < 3 ? "good" : "bad"}" style="--v:${(p / colMax[c]).toFixed(2)}">${pct(p)}</td>`).join("");
      return `<tr class="${cut}"><td class="seed num">${r.seed}</td><td>${teamChip(r.i)}</td>${cells}
        <td class="qualcell"><div class="qualbar"><i style="width:${(r.qual * 90).toFixed(1)}px"></i><b class="num">${pct(r.qual)}</b></div></td>
        <td><span class="likely ${best < 3 ? "good" : "bad"}">${S.FINISHES[best]}</span> <span class="muted num">${pct(r.f[best], 0)}</span></td></tr>`;
    }).join("");
    $("finishTable").innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>`;

    const top = (arr, k = 3) => arr.slice(0, k);
    const list = (title, items) => `<div class="insight"><h3>${title}</h3><ol>${items.map(([i, p]) => `<li>${teamChip(i)}<b>${pct(p)}</b></li>`).join("")}</ol></div>`;
    const by = (fn, d = -1) => [...rows].sort((a, b) => (fn(a) - fn(b)) * d).map((r) => [r.i, fn(r)]);
    const tossups = [...rows].sort((a, b) => Math.abs(a.qual - 0.5) - Math.abs(b.qual - 0.5)).map((r) => [r.i, r.qual]);
    renderSensitivity();
    $("insights").innerHTML =
      list("Most likely 3–0", top(by((r) => r.f[0]))) +
      list("Most likely 0–3", top(by((r) => r.f[5]))) +
      list("Safest to qualify", top(by((r) => r.qual))) +
      list("Toss-ups (qualify chance)", top(tossups));
  }

  /** Qualify chance with HLTV only vs VRS only, for the teams whose fate depends most on the ranking. */
  function renderSensitivity() {
    const d = state.many.data;
    const qual = (run) => run.counts.map((c) => (c[0] + c[1] + c[2]) / run.count);
    const h = qual(d.runs[0]), v = qual(d.runs[SWEEP.length - 1]);
    const order = state.teams.map((_, i) => i).sort((a, b) => Math.abs(v[b] - h[b]) - Math.abs(v[a] - h[a]));
    $("sensitivity").innerHTML = order.map((i) => {
      const gap = v[i] - h[i], lo = Math.min(v[i], h[i]);
      const who = Math.abs(gap) < 0.005 ? `<span class="muted">same</span>`
        : `<span class="${gap > 0 ? "v" : "h"}">${gap > 0 ? "VRS" : "HLTV"} +${Math.round(Math.abs(gap) * 100)}</span>`;
      return `<div class="srow" title="${esc(state.teams[i].name)}: ${pct(h[i])} with HLTV only, ${pct(v[i])} with VRS only">${teamChip(i)}
        <div class="dumb"><i class="bar" style="left:${(lo * 100).toFixed(1)}%;width:${(Math.abs(gap) * 100).toFixed(1)}%"></i>
        <i class="dot h" style="left:${(h[i] * 100).toFixed(1)}%"></i><i class="dot v" style="left:${(v[i] * 100).toFixed(1)}%"></i></div>
        <span class="gap num">${who}</span></div>`;
    }).join("");
  }

  function bindManyControls() {
    $("finishTable").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-sort]"); if (!b) return;
      const s = state.many.sort, k = b.dataset.sort;
      state.many.sort = { key: k, dir: s.key === k ? -s.dir : (k === "seed" || k === "name" ? 1 : -1) };
      renderMany();
    });
    const setCount = (n) => {
      n = Math.max(100, Math.min(MAX_PER_WEIGHT, Math.round(n) || 50000));
      state.many.count = n; $("count").value = n; updateModelLabels(); save(); requestMany(0);
    };
    $("countPresets").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setCount(+b.dataset.count); });
    $("count").addEventListener("change", (e) => setCount(+e.target.value));
    $("seed").addEventListener("change", (e) => {
      const v = Math.max(0, Math.min(4294967295, Math.round(+e.target.value) || 0));
      state.many.seed = v; e.target.value = v; save(); requestMany(0);
    });
    $("run").addEventListener("click", () => {
      state.many.seed = (state.many.seed + 1) >>> 0; $("seed").value = state.many.seed; save(); requestMany(0);
    });
  }

  // ------------------------------------------------------------ Pick'Em builder (drag & drop)

  const ZONES = [
    { slot: 0, label: "3–0", cls: "z0" },
    { slot: 1, label: "Advance · 3–1 or 3–2", cls: "z1" },
    { slot: 2, label: "0–3", cls: "z2" },
  ];
  const drag = { src: null, tile: null, startX: 0, startY: 0, pointerId: null, active: false, ghost: null, over: null, justDragged: false };
  let selected = null;      // click-to-place source, same shape as drag.src
  let focusKey = null;      // restores keyboard focus after a re-render

  const slotProbs = () => {
    const d = viewData();
    return d ? S.slotProbabilities(d.counts, d.count) : null;
  };

  function tileHTML(team, { prob = null, v = 0, zc = "", attrs = "", chips = "", removable = false, cls = "", focusable = true } = {}) {
    const name = state.teams[team].name;
    return `<div class="tile ${cls}" ${focusable ? 'tabindex="0" role="button"' : ""} data-team="${team}" ${attrs} style="--v:${v.toFixed(2)};${zc}"
      aria-label="${esc(name)}${prob !== null ? ", " + pct(prob, 0) : ""}" title="${esc(name)}${prob !== null ? " · " + pct(prob, 1) : ""}">
      <span class="tlogo">${teamLogo(team)}</span>
      <span class="tprob num">${prob !== null ? pct(prob, 0) : "&nbsp;"}</span>${scoresHTML(team, "tscores")}${chips}
      ${removable ? `<button class="remove" aria-label="Remove ${esc(name)} from the card" title="Remove">×</button>` : ""}</div>`;
  }

  const ICON_ERASER = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>`;
  const ICON_TRASH = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;

  function maximizeHTML(card) {
    const t = state.target;
    return `<div class="maxctl" role="group" aria-label="Fill ${esc(card.name)} automatically">
      <button class="btn small" data-act="max" title="Replace this card with the best one for the goal on the right">Maximize</button>
      <select class="goal" aria-label="What to maximize">
        <option value="p" ${state.maxGoal === "p" ? "selected" : ""}>chance of ${t}+ right</option>
        <option value="exp" ${state.maxGoal === "exp" ? "selected" : ""}>number of right picks</option>
      </select>
      <span class="tip" tabindex="0" aria-describedby="tip-${esc(card.name.slice(-1))}"><span class="tipicon" aria-hidden="true">?</span>
        <span class="tipbox" role="tooltip" id="tip-${esc(card.name.slice(-1))}">
          <b>Chance of ${t}+ right</b> finds the card most likely to reach your target of ${t} correct picks, which is what the Pick’Em challenge asks for. It scores cards on the simulated brackets, so it accounts for picks that rise and fall together.
          <b>Number of right picks</b> finds the card with the highest average number of correct picks, judging each pick on its own.
          <span class="muted">Both use the “Odds from” setting and replace this card. Usually they differ by a swap or two, if at all.</span>
        </span></span>
    </div>`;
  }

  const sourceKey = (src) => (src ? (src.type === "pool" ? `pool:${src.team}` : `${src.card}:${src.slot}:${src.pos}`) : "");

  function renderPickem() {
    if (drag.active) return;
    const P = slotProbs();
    const metric = state.poolMetric;
    const zcolor = ["--zc:var(--good)", "--zc:var(--accent)", "--zc:var(--bad)"];

    // Pool
    document.querySelectorAll("#poolMetric button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.metric === metric)));
    const order = state.teams.map((_, i) => i);
    if (P) order.sort((a, b) => P[b][metric] - P[a][metric] || a - b);
    const metricMax = P ? Math.max(...P.map((p) => p[metric])) || 1 : 1;
    $("poolTiles").innerHTML = order.map((i) => {
      const chips = state.cards.map((c) => c.slots.flat().includes(i) ? `<i class="chip-card" title="On ${esc(c.name)}">${esc(c.name.slice(-1))}</i>` : "").join("");
      const isSel = selected?.type === "pool" && selected.team === i;
      return tileHTML(i, { prob: P ? P[i][metric] : null, v: P ? P[i][metric] / metricMax : 0, zc: zcolor[metric],
        chips: chips ? `<span class="chips">${chips}</span>` : "", cls: isSel ? "selected" : "" });
    }).join("");
    $("pool").classList.toggle("has-sel", !!selected);
    $("poolHint").textContent = P ? `Tile shows each team’s chance of ${S.SLOT_LABELS[metric]}. Sorted high to low.` : "Waiting for the simulation…";

    // Cards
    const total = state.cards.length;
    const rec = state.results.size ? realRecords() : null;
    $("addCard").disabled = total >= 4;
    $("cards").classList.toggle("has-sel", !!selected);
    $("cards").innerHTML = state.cards.map((card, c) => {
      const placed = card.slots.flat().filter((t) => t >= 0).length;
      const zones = ZONES.map(({ slot, label, cls }) => `<div class="zone ${cls}" data-card="${c}" data-slot="${slot}">
        <h4>${label} <em>${card.slots[slot].filter((t) => t >= 0).length}/${S.SLOT_SIZES[slot]}</em></h4>
        <div class="slotrow">${card.slots[slot].map((team, pos) => {
          const key = `${c}:${slot}:${pos}`;
          const isSel = selected && sourceKey(selected) === key;
          const status = team >= 0 && rec ? S.pickStatus(slot, rec.wins[team], rec.losses[team]) : "open";
          const mark = status === "open" ? "" : `<span class="pickmark ${status}" title="${status === "correct" ? "Already correct" : "Already wrong"} from real results">${status === "correct" ? "✓" : "✗"}</span>`;
          const inner = team >= 0
            ? tileHTML(team, { prob: P ? P[team][slot] : null, v: P ? Math.min(1, P[team][slot] / (slot === 0 ? 0.5 : 1)) : 0,
              zc: zcolor[slot], attrs: `data-card="${c}" data-slot="${slot}" data-pos="${pos}"`, removable: true,
              cls: [isSel ? "selected" : "", status !== "open" ? "pick-" + status : ""].join(" "), chips: mark })
            : `<span class="slot-empty" aria-hidden="true">+</span>`;
          return `<div class="slot ${team >= 0 ? "filled" : ""}" data-card="${c}" data-slot="${slot}" data-pos="${pos}"
            ${team < 0 ? `tabindex="0" role="button" aria-label="${esc(card.name)}, ${label}, empty slot ${pos + 1}"` : ""}>${inner}</div>`;
        }).join("")}</div></div>`).join("");
      return `<article class="pcard" data-card="${c}">
        <header>
          <h3><i class="swatch-dot" style="background:${CARD_COLORS[c % CARD_COLORS.length]}"></i>${esc(card.name)}${placed < 10 ? ` <small class="muted num">${placed}/10</small>` : ""}</h3>
          <div class="cstats">${cardStatsHTML(c)}</div>
          <div class="toolbar">${maximizeHTML(card)}
          <button class="iconbtn" data-act="clear" title="Clear all picks on ${esc(card.name)}" aria-label="Clear ${esc(card.name)}">${ICON_ERASER}</button>
          ${total > 1 ? `<button class="iconbtn danger" data-act="delete" title="Delete ${esc(card.name)}" aria-label="Delete ${esc(card.name)}">${ICON_TRASH}</button>` : ""}</div>
        </header>
        <div class="zones">${zones}</div></article>`;
    }).join("");

    renderSweep();

    if (focusKey) {
      const el = document.querySelector(`#pickemPanel [data-card="${focusKey.split(":")[0]}"][data-slot="${focusKey.split(":")[1]}"][data-pos="${focusKey.split(":")[2]}"][tabindex]`)
        || document.querySelector(`#pickemPanel .slot[data-card="${focusKey.split(":")[0]}"][data-slot="${focusKey.split(":")[1]}"][data-pos="${focusKey.split(":")[2]}"]`);
      el?.focus();
      focusKey = null;
    }
  }

  /** Caches expensive per-simulation computations until the next simulation run replaces `data`. */
  const memo = (data, key, fn) => {
    if (!data.cache.has(key)) data.cache.set(key, fn());
    return data.cache.get(key);
  };
  const slotsKey = (slots) => slots.map((s) => s.join(".")).join("/");

  /** Scenario score for one card: correct picks in the bracket currently shown on the Scenario page. */
  function scenarioScore(card) {
    const finish = state.single.result?.finish;
    if (!finish) return "–";
    const picks = S.flattenCard(card.slots).filter(([t]) => t >= 0);
    return `${S.hitsFor(finish, picks)}/${picks.length}`;
  }

  function cardStatsHTML(c) {
    const card = state.cards[c], data = viewData(), all = state.many.data;
    const placed = card.slots.flat().filter((t) => t >= 0).length;
    let scen = `<div class="bigstat scen"><b class="num scen-score" data-card="${c}">${scenarioScore(card)}</b><span>this scenario</span></div>`;
    if (state.results.size) {
      const { wins, losses } = realRecords();
      const prog = S.cardProgress(card.slots, wins, losses);
      const reached = prog.correct >= state.target;
      scen = `<div class="bigstat real ${reached ? "reached" : ""}"><b class="num">${prog.correct}<small>/${placed}</small></b><span>${reached ? "target reached" : `already right · ${prog.wrong} wrong`}</span></div>` + scen;
    }
    if (!S.isCardValid(card.slots)) {
      let extra = "";
      if (data && placed) {
        const P = slotProbs();
        const sofar = card.slots.reduce((sum, teams, slot) => sum + teams.reduce((acc, t) => acc + (t >= 0 ? P[t][slot] : 0), 0), 0);
        extra = ` Expected so far: ${sofar.toFixed(2)}.`;
      }
      return `<p class="warn">Place ${10 - placed} more ${10 - placed === 1 ? "team" : "teams"} to see the odds.${extra}</p>${scen}`;
    }
    if (!data) return `<p class="muted">Waiting for the simulation…</p>${scen}`;
    const dist = memo(all, `dist:${state.many.view}:${slotsKey(card.slots)}`, () => S.hitDistribution(data.codes, N, data.count, S.flattenCard(card.slots)));
    const { pAtLeast, expected } = S.cardStats(dist, data.count, state.target);
    const shares = dist.map((d) => d / data.count), max = Math.max(...shares);
    return `<div class="bigstat"><b class="num">${pct(pAtLeast)}</b><span>chance of ${state.target}+ right</span></div>
      <div class="bigstat"><b class="num">${expected.toFixed(2)}</b><span>avg right picks</span></div>${scen}
      <div class="minihist"><div class="hist" role="img" aria-label="Distribution of correct picks">${shares.map((sh, k) =>
        `<div class="${k >= state.target ? "ok" : ""}" title="${k} correct: ${pct(sh)}"><i style="height:${(100 * sh / max).toFixed(1)}%"></i></div>`).join("")}</div>
        <div class="histlabels">${shares.map((_, k) => `<span>${k}</span>`).join("")}</div></div>`;
  }

  // ------------------------------------------------------------ cards across VRS weights

  /** Per-card stats at every SWEEP weight plus the pooled average, scored on identical brackets. */
  function sweepStats() {
    const d = state.many.data, t = state.target, byP = state.sweepMetric === "p";
    const cards = state.cards.map((card, i) => ({ card, i })).filter(({ card }) => S.isCardValid(card.slots));
    const cols = [...d.runs.map((run, k) => ({ view: k, run })), { view: "avg", run: d.pooled }];
    return {
      cards,
      cols: cols.map(({ view, run }) => {
        const hits = cards.map(({ card }) => memo(d, `hits:${view}:${slotsKey(card.slots)}`,
          () => S.bracketHits(run.codes, N, run.count, S.flattenCard(card.slots))));
        const values = hits.map((h) => {
          let atLeast = 0, sum = 0;
          for (let s = 0; s < h.length; s++) { sum += h[s]; if (h[s] >= t) atLeast++; }
          return byP ? atLeast / h.length : sum / h.length;
        });
        const order = values.map((_, k) => k).sort((a, b) => values[b] - values[a]);
        let leader = null;
        if (cards.length > 1) {
          const lead = S.pairedLead(hits[order[0]], hits[order[1]], byP ? t : null);
          leader = { k: order[0], margin: lead.diff, tied: lead.diff < 2 * lead.se };
        }
        return { view, values, leader };
      }),
    };
  }

  function sweepSummary(stats) {
    if (stats.cards.length < 2) return "";
    const leaders = stats.cols.slice(0, SWEEP.length).map((c) => (c.leader.tied ? -1 : c.leader.k));
    const name = (k) => esc(stats.cards[k].card.name);
    if (leaders.every((k) => k === leaders[0] && k >= 0)) return `<b>${name(leaders[0])}</b> leads at every VRS weight.`;
    if (leaders.every((k) => k < 0)) return "No card is clearly ahead at any weight: the differences are within simulation noise.";
    const runs = [];
    leaders.forEach((k, i) => {
      const last = runs[runs.length - 1];
      if (last && last.k === k) last.to = i; else runs.push({ k, from: i, to: i });
    });
    const span = (r) => (r.from === r.to ? `${SWEEP[r.from] * 100}%` : `${SWEEP[r.from] * 100}–${SWEEP[r.to] * 100}%`);
    return "Depends on the model: " + runs.map((r) => r.k < 0 ? `too close to call at ${span(r)} VRS` : `<b>${name(r.k)}</b> leads at ${span(r)} VRS`).join(", ") + ".";
  }

  function renderSweep() {
    const box = $("sweepBody");
    if (!box) return;
    document.querySelectorAll("#sweepMetric button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.metric === state.sweepMetric)));
    if (!state.many.data) { box.innerHTML = `<p class="muted">Waiting for the simulation…</p>`; return; }
    const stats = sweepStats();
    if (!stats.cards.length) { box.innerHTML = `<p class="muted">Complete a card to see how it holds up across VRS weights.</p>`; return; }
    const byP = state.sweepMetric === "p";
    const fmt = (v) => (byP ? pct(v) : v.toFixed(2));
    const color = (k) => CARD_COLORS[stats.cards[k].i % CARD_COLORS.length];

    // Line chart over the five weights
    const W = 560, H = 210, L = 46, R = 34, T = 14, B = 34, pw = W - L - R, ph = H - T - B;
    const pts = stats.cols.slice(0, SWEEP.length);
    const all = pts.flatMap((c) => c.values);
    let lo = Math.min(...all), hi = Math.max(...all);
    const pad = Math.max(byP ? 0.01 : 0.05, (hi - lo) * 0.15);
    lo = Math.max(0, lo - pad); hi = hi + pad;
    const x = (w) => L + w * pw, y = (v) => T + ph * (1 - (v - lo) / (hi - lo));
    const ticks = Array.from({ length: 5 }, (_, i) => lo + (hi - lo) * i / 4);
    const grid = ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="gl"/>
      <text x="${L - 6}" y="${(y(v) + 3.5).toFixed(1)}" class="yl">${byP ? (v * 100).toFixed(hi - lo < 0.06 ? 1 : 0) + "%" : v.toFixed(2)}</text>`).join("");
    const xl = SWEEP.map((w) => `<text x="${x(w)}" y="${H - 14}" class="xl">${w === 0 ? "HLTV only" : w === 1 ? "VRS only" : w * 100 + "%"}</text>`).join("");
    const slider = state.settings.vrsWeight;
    const marker = `<line x1="${x(slider)}" x2="${x(slider)}" y1="${T}" y2="${T + ph}" class="mk"/><text x="${x(slider)}" y="${H - 2}" class="mkl">slider</text>`;
    const lines = stats.cards.map((c, k) => {
      const path = SWEEP.map((w, j) => `${x(w).toFixed(1)},${y(pts[j].values[k]).toFixed(1)}`).join(" ");
      const dots = SWEEP.map((w, j) => `<circle cx="${x(w).toFixed(1)}" cy="${y(pts[j].values[k]).toFixed(1)}" r="4" style="fill:${color(k)}">
        <title>${esc(c.card.name)} at ${weightLabel(w)}: ${fmt(pts[j].values[k])}</title></circle>`).join("");
      return `<polyline points="${path}" style="stroke:${color(k)}"/>${dots}`;
    }).join("");
    const svg = `<svg class="sweepchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${byP ? `Chance of ${state.target}+ correct` : "Expected correct picks"} per card at each VRS weight">
      ${grid}${xl}${marker}${lines}</svg>`;

    // Table: one row per card, one column per weight plus the pooled average
    const head = stats.cols.map((c) => `<th><button data-view="${c.view}" aria-pressed="${String(c.view) === String(state.many.view)}"
      title="Show odds from ${c.view === "avg" ? "the average of all weights" : weightLabel(SWEEP[c.view])} in the cards, team pool and finish table">
      ${c.view === "avg" ? "Avg" : SWEEP[c.view] * 100 + "%"}</button></th>`).join("");
    const rows = stats.cards.map((c, k) => `<tr><th scope="row"><i class="swatch-dot" style="background:${color(k)}"></i>${esc(c.card.name)}</th>${stats.cols.map((col) => {
      const lead = col.leader && col.leader.k === k;
      const sel = String(col.view) === String(state.many.view) ? "sel" : "";
      return `<td class="num ${sel} ${lead ? (col.leader.tied ? "lead tied" : "lead") : ""}">${fmt(col.values[k])}</td>`;
    }).join("")}</tr>`).join("");
    const leadRow = stats.cards.length > 1 ? `<tr class="leadrow"><th scope="row">Leader</th>${stats.cols.map((col) => col.leader.tied
      ? `<td class="${String(col.view) === String(state.many.view) ? "sel" : ""}" title="Gap ${byP ? (col.leader.margin * 100).toFixed(2) + " pts" : col.leader.margin.toFixed(3)} is within simulation noise">tie</td>`
      : `<td class="${String(col.view) === String(state.many.view) ? "sel" : ""}"><i class="swatch-dot" style="background:${color(col.leader.k)}"></i>${byP ? "+" + (col.leader.margin * 100).toFixed(1) : "+" + col.leader.margin.toFixed(2)}</td>`).join("")}</tr>` : "";
    box.innerHTML = `${svg}<div class="sweepside"><table class="data sweeptable"><thead><tr><th class="left">VRS weight</th>${head}</tr></thead>
      <tbody>${rows}${leadRow}</tbody></table><p class="sweepsum">${sweepSummary(stats)}</p></div>`;
  }

  function updateAllCards() { renderPickem(); renderScenario(); }

  /** Applies a drop. Returns true when the cards changed. */
  function applyDrop(src, target) {
    if (!src || !target) return false;
    if (target.type === "pool") {
      if (src.type !== "slot") return false;
      state.cards[src.card].slots[src.slot][src.pos] = -1;
      return true;
    }
    const slots = state.cards[target.card].slots;
    let { slot, pos } = target;
    if (target.type === "zone") {
      pos = slots[slot].indexOf(-1);
      if (pos < 0) return false;                       // zone is full: drop on a specific team to replace it
    }
    const team = src.team, occupant = slots[slot][pos];
    if (src.type === "slot" && src.card === target.card) {   // move / swap inside one card
      slots[src.slot][src.pos] = occupant;
      slots[slot][pos] = team;
      return true;
    }
    // From the pool or another card (copy). If the team is already on this card, it moves here.
    slots.forEach((arr, s) => arr.forEach((t, p) => { if (t === team) arr[p] = occupant; }));
    slots[slot][pos] = team;
    return true;
  }

  function commit(changed) {
    if (!changed) return;
    save(); renderPickem(); renderScenario();
  }

  function targetFromElement(el) {
    const slotEl = el?.closest?.(".slot");
    if (slotEl) return { type: "slot", card: +slotEl.dataset.card, slot: +slotEl.dataset.slot, pos: +slotEl.dataset.pos, el: slotEl };
    const zoneEl = el?.closest?.(".zone");
    if (zoneEl) return { type: "zone", card: +zoneEl.dataset.card, slot: +zoneEl.dataset.slot, el: zoneEl };
    const poolEl = el?.closest?.("#pool");
    if (poolEl) return { type: "pool", el: poolEl };
    return null;
  }

  function sourceFromTile(tile) {
    const team = +tile.dataset.team;
    return tile.dataset.card === undefined ? { type: "pool", team }
      : { type: "slot", team, card: +tile.dataset.card, slot: +tile.dataset.slot, pos: +tile.dataset.pos };
  }

  function endDrag() {
    drag.ghost?.remove();
    drag.tile?.classList.remove("dragging");
    drag.over?.classList.remove("over");
    document.body.classList.remove("is-dragging");
    Object.assign(drag, { src: null, tile: null, active: false, ghost: null, over: null, pointerId: null });
  }

  function bindPickem() {
    const root = $("pickemPanel");

    root.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const tile = e.target.closest(".tile");
      if (!tile || e.target.closest(".remove")) return;
      Object.assign(drag, { src: sourceFromTile(tile), tile, startX: e.clientX, startY: e.clientY, pointerId: e.pointerId, active: false });
    });

    document.addEventListener("pointermove", (e) => {
      if (!drag.src || e.pointerId !== drag.pointerId) return;
      if (!drag.active) {
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 6) return;
        drag.active = true;
        selected = null;
        drag.tile.classList.add("dragging");
        drag.ghost = drag.tile.cloneNode(true);
        drag.ghost.classList.add("ghost");
        drag.ghost.removeAttribute("tabindex");
        document.body.appendChild(drag.ghost);
        document.body.classList.add("is-dragging");
      }
      e.preventDefault();
      drag.ghost.style.left = e.clientX + "px";
      drag.ghost.style.top = e.clientY + "px";
      if (e.clientY < 70) window.scrollBy(0, -14); else if (e.clientY > innerHeight - 70) window.scrollBy(0, 14);
      const target = targetFromElement(document.elementFromPoint(e.clientX, e.clientY));
      const el = target?.el ?? null;
      if (el !== drag.over) { drag.over?.classList.remove("over"); el?.classList.add("over"); drag.over = el; }
    });

    const finish = (e) => {
      if (!drag.src || e.pointerId !== drag.pointerId) return;
      if (drag.active) {
        const target = e.type === "pointerup" ? targetFromElement(document.elementFromPoint(e.clientX, e.clientY)) : null;
        const src = drag.src;
        endDrag();
        drag.justDragged = true;
        setTimeout(() => (drag.justDragged = false), 60);
        commit(applyDrop(src, target));
      } else {
        drag.src = null; drag.tile = null;
      }
    };
    document.addEventListener("pointerup", finish);
    document.addEventListener("pointercancel", finish);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { if (drag.active) endDrag(); if (selected) { selected = null; renderPickem(); } }
    });

    // Click-to-place (also what keyboard activation uses)
    root.addEventListener("click", async (e) => {
      if (drag.justDragged) return;
      const keyboard = e.detail === 0;
      const removeBtn = e.target.closest(".remove");
      if (removeBtn) {
        const t = removeBtn.closest(".tile");
        state.cards[+t.dataset.card].slots[+t.dataset.slot][+t.dataset.pos] = -1;
        selected = null; commit(true); return;
      }
      const act = e.target.closest("button[data-act]");
      if (act) { await runCardAction(act); return; }

      const tile = e.target.closest(".tile");
      const target = targetFromElement(e.target);
      if (!selected) {
        if (tile) { selected = sourceFromTile(tile); renderPickem(); }
        return;
      }
      const src = selected;
      if (!target) { selected = null; renderPickem(); return; }
      if (target.type === "pool" && src.type === "pool") {   // switch / toggle selection in the pool
        selected = tile && tile.dataset.team !== String(src.team) ? sourceFromTile(tile) : null;
        renderPickem(); return;
      }
      selected = null;
      if (keyboard && target.type === "slot") focusKey = `${target.card}:${target.slot}:${target.pos}`;
      if (!applyDrop(src, target)) renderPickem(); else commit(true);
    });

    root.addEventListener("change", (e) => {
      if (!e.target.matches("select.goal")) return;
      state.maxGoal = e.target.value;
      try { localStorage.setItem("major-sim:maxGoal", state.maxGoal); } catch { /* ignore */ }
      document.querySelectorAll("select.goal").forEach((sel) => { sel.value = state.maxGoal; });
    });
    try { state.maxGoal = localStorage.getItem("major-sim:maxGoal") === "exp" ? "exp" : "p"; } catch { /* ignore */ }

    root.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches(".tile, .slot")) { e.preventDefault(); e.target.click(); }
    });

    $("poolMetric").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state.poolMetric = +b.dataset.metric; renderPickem();
    });
    $("oddsView").innerHTML = `<option value="avg">Average of all weights</option>` +
      SWEEP.map((w, k) => `<option value="${k}">${weightLabel(w)}</option>`).join("");
    $("oddsView").addEventListener("change", (e) => setView(e.target.value === "avg" ? "avg" : +e.target.value));
    $("sweep").addEventListener("click", (e) => {
      const v = e.target.closest("button[data-view]");
      if (v) { setView(v.dataset.view === "avg" ? "avg" : +v.dataset.view); return; }
      const mb = e.target.closest("#sweepMetric button");
      if (mb) { state.sweepMetric = mb.dataset.metric; renderSweep(); }
    });
    $("toggleBuilder").addEventListener("click", () => {
      state.builderHidden = !state.builderHidden;
      try { localStorage.setItem("major-sim:builderHidden", state.builderHidden ? "1" : "0"); } catch { /* ignore */ }
      applyBuilderState();
    });
    try { state.builderHidden = localStorage.getItem("major-sim:builderHidden") === "1"; } catch { /* ignore */ }
    applyBuilderState();
    $("target").addEventListener("change", (e) => {
      state.target = Math.max(1, Math.min(10, Math.round(+e.target.value) || 5)); e.target.value = state.target;
      renderPickem(); save();
    });
    $("addCard").addEventListener("click", () => {
      if (state.cards.length >= 4) return;
      const used = new Set(state.cards.map((c) => c.name));
      const letter = "ABCD".split("").find((l) => !used.has("Card " + l));
      state.cards.push({ name: "Card " + letter, slots: [[-1, -1], new Array(6).fill(-1), [-1, -1]] });
      $("addCard").disabled = state.cards.length >= 4;
      commit(true);
    });
  }

  function applyBuilderState() {
    $("pickemPanel").classList.toggle("collapsed", !!state.builderHidden);
    $("toggleBuilder").textContent = state.builderHidden ? "Edit cards" : "Hide builder";
    $("toggleBuilder").setAttribute("aria-expanded", String(!state.builderHidden));
  }

  async function runCardAction(btn) {
    const c = +btn.closest(".pcard").dataset.card, card = state.cards[c], data = viewData();
    const act = btn.dataset.act;
    selected = null;
    if (act === "clear") { card.slots = [[-1, -1], new Array(6).fill(-1), [-1, -1]]; commit(true); return; }
    if (act === "delete") {
      state.cards.splice(c, 1);
      $("addCard").disabled = false;
      commit(true); return;
    }
    if (!data) { $("status").textContent = "Run a simulation first."; return; }
    const best = S.bestExpectedCard(S.slotProbabilities(data.counts, data.count));
    if (act === "max" && state.maxGoal === "exp") card.slots = best;
    else {
      const label = btn.textContent;
      btn.disabled = true; btn.textContent = "Optimizing…";
      await new Promise((r) => setTimeout(r, 30));
      const extra = S.isCardValid(card.slots) ? [card.slots.map((x) => [...x])] : [];
      card.slots = S.optimizeCard(data.codes, N, data.count, best, state.target, 250000, extra);
    }
    commit(true);
  }

  // ------------------------------------------------------------ view mode (logos only)

  function applyViewMode() {
    document.body.classList.toggle("hide-scores", !!state.hideScores);
    $("scoresToggle").setAttribute("aria-pressed", String(!state.hideScores));
    requestAnimationFrame(drawFlow);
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
      if (name === "scenario") requestAnimationFrame(drawFlow);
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
    bindTabs(); bindModelControls(); bindScenarioControls(); bindManyControls(); bindPickem(); bindViewMode();
    loadEvent(events[0].id);
  }

  boot();
})();
