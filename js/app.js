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

  const state = {
    event: null,
    teams: [],
    settings: { ...S.DEFAULT_SETTINGS },
    adjusts: [],
    model: null,
    single: { seed: DEFAULT_SEED, mode: "chalk", forced: new Map(), result: null, flow: [], ribbons: [], focused: null },
    many: { count: 100000, seed: DEFAULT_SEED, token: 0, running: false, data: null, sort: { key: "qual", dir: -1 }, timer: 0 },
    cards: [],
    target: 5,
    poolMetric: 1,
    hideScores: false,
    matrixFmt: "bo1",
    matchup: { a: 0, b: 1 },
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

  const storageKey = () => "major-sim:" + state.event.id;
  function save() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify({
        settings: state.settings, adjusts: state.adjusts, cards: state.cards.map((c) => ({ name: c.name, slots: c.slots })),
        target: state.target, count: state.many.count, seed: state.many.seed,
      }));
    } catch { /* storage unavailable (e.g. private mode): ignore */ }
  }
  function loadSaved() {
    try { return JSON.parse(localStorage.getItem(storageKey()) || "null"); } catch { return null; }
  }

  // ------------------------------------------------------------ event loading

  function defaultCards(event) {
    const idx = Object.fromEntries(event.teams.map((t, i) => [t.name, i]));
    return (event.cards || []).map((c) => ({
      name: c.name,
      slots: [c.threeZero, c.advance, c.zeroThree].map((names) => names.map((n) => idx[n] ?? -1)),
    }));
  }

  function loadEvent(id) {
    const event = events.find((e) => e.id === id) || events[0];
    if (event.teams.length !== N) throw new Error("This simulator expects 16-team Swiss stages.");
    state.event = event;
    state.teams = event.teams;
    state.settings = { ...S.DEFAULT_SETTINGS };
    state.adjusts = event.teams.map((t) => t.adjust || 0);
    state.cards = defaultCards(event);
    state.single = { seed: DEFAULT_SEED, mode: "chalk", forced: new Map(), result: null, flow: [], ribbons: [], focused: null };
    state.many.data = null;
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
      state.many.count = saved.count || state.many.count;
      state.many.seed = saved.seed ?? state.many.seed;
    }

    $("eventLabel").textContent = `${event.name} · ${event.stage}`;
    document.title = `${event.name} ${event.stage} · Pick’Em Simulator`;
    renderPickem();
    buildRatingsTable();
    buildMatchupSelects();
    renderAbout();
    syncControls();
    recompute(true);
  }

  // ------------------------------------------------------------ model

  function recompute(immediate = false) {
    state.model = S.buildModel(state.teams, state.settings, state.adjusts);
    updateRatings();
    renderMatchup();
    renderMatrix();
    renderScenario();
    scheduleMany(immediate ? 0 : 350);
    save();
  }

  function syncControls() {
    const s = state.settings;
    $("weight").value = Math.round(s.vrsWeight * 100);
    $("vrsScale").value = s.vrsScale;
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
    document.querySelectorAll("#weightPresets button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.w === w)));
    document.querySelectorAll("#hltvMode button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === s.hltvScaleMode)));
    $("hltvManual").disabled = s.hltvScaleMode !== "manual";
    document.querySelectorAll("#countPresets button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.count === state.many.count)));
    const auto = S.calibrateHltvScale(state.teams, s);
    const r = S.vrsHltvCorrelation(state.teams);
    $("hltvNote").textContent = s.hltvScaleMode === "auto"
      ? `Calibrated to ${auto.toFixed(2)} by regressing VRS on ln(HLTV points) across the 16 teams (correlation r = ${r.toFixed(2)}).`
      : `Manual value in use. Auto-calibration would give ${auto.toFixed(2)}.`;
  }

  function bindModelControls() {
    $("weight").addEventListener("input", (e) => { state.settings.vrsWeight = +e.target.value / 100; updateModelLabels(); recompute(); });
    $("weightPresets").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state.settings.vrsWeight = +b.dataset.w / 100; syncControls(); recompute();
    });
    $("vrsScale").addEventListener("change", (e) => {
      const v = +e.target.value;
      if (v >= 100 && v <= 1500) { state.settings.vrsScale = v; updateModelLabels(); recompute(); } else e.target.value = state.settings.vrsScale;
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
    $("mA").addEventListener("change", (e) => { state.matchup.a = +e.target.value; renderMatchup(); });
    $("mB").addEventListener("change", (e) => { state.matchup.b = +e.target.value; renderMatchup(); });
  }

  // ------------------------------------------------------------ model tab views

  function buildRatingsTable() {
    $("ratingsTable").innerHTML = `<thead><tr><th>#</th><th>Team</th><th>VRS</th><th>HLTV</th>
      <th title="VRS signal in Elo points vs field average">VRS signal</th><th title="HLTV signal in Elo points vs field average">HLTV signal</th>
      <th title="Elo points added on top of the blend">Manual</th><th title="Blended rating used for win probabilities">Rating</th></tr></thead><tbody>` +
      state.teams.map((t, i) => `<tr><td class="seed num">${i + 1}</td><td>${teamChip(i)}</td><td class="num">${t.vrs}</td><td class="num">${t.hltv}</td>
        <td class="num" id="rv${i}"></td><td class="num" id="rh${i}"></td>
        <td><input class="adj num" id="adj${i}" data-team="${i}" type="number" min="-600" max="600" step="1" value="${state.adjusts[i]}" aria-label="Manual Elo adjustment for ${esc(t.name)}"></td>
        <td class="num"><b id="rb${i}"></b></td></tr>`).join("") + "</tbody>";
  }

  function updateRatings() {
    const m = state.model;
    state.teams.forEach((_, i) => {
      $("rv" + i).textContent = signed(S.natsToElo(m.vrsNats[i]));
      $("rh" + i).textContent = signed(S.natsToElo(m.hltvNats[i]));
      $("rb" + i).textContent = signed(S.natsToElo(m.strength[i]));
      $("adj" + i).value = state.adjusts[i];
    });
  }

  function buildMatchupSelects() {
    const opts = state.teams.map((t, i) => `<option value="${i}">${esc(t.name)}</option>`).join("");
    $("mA").innerHTML = opts; $("mB").innerHTML = opts;
    $("mA").value = state.matchup.a; $("mB").value = state.matchup.b;
  }

  function renderMatchup() {
    const { a, b } = state.matchup, m = state.model;
    const rows = [
      ["VRS only (Bo1)", S.pairProb(m.vrsNats, a, b)],
      ["HLTV only (Bo1)", S.pairProb(m.hltvNats, a, b)],
      ["Blend + manual (Bo1)", m.prob[a][b]],
      ["Blend + manual (Bo3)", S.seriesProb(m.prob[a][b])],
    ];
    $("matchupRows").innerHTML = rows.map(([label, p]) => `<div class="prob-row"><span class="lbl">${label}</span>
      <div class="probbar" role="img" aria-label="${esc(state.teams[a].name)} ${pct(p, 0)}, ${esc(state.teams[b].name)} ${pct(1 - p, 0)}">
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
    const sources = (state.event.sources || []).map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(" · ");
    const asOf = state.event.ratingsAsOf || {};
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
        <li><span class="chip assume">Assumption</span>A VRS/HLTV win chance applies to one map and to Bo1 matches alike. Map vetoes, side picks, form, roster changes and rating uncertainty are not modelled. If upsets look too rare, raise the VRS scale or lower the weight on the more confident signal.</li>
        <li><span class="chip assume">Assumption</span>Rematch edge cases: if every pairing option contains a rematch, the option with the fewest rematches is used (the rulebook does not specify this).</li>
      </ul>
      <p class="note">Ratings: VRS as of ${esc(asOf.vrs || "n/a")}, HLTV as of ${esc(asOf.hltv || "n/a")}. Sources: ${sources}</p>`;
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
      res = S.runScenario(state.model.prob, { seed: s.seed, forced: s.forced, mode: s.mode });
      const active = new Set(res.trace.map((m) => m.key));
      let pruned = false;
      for (const key of [...s.forced.keys()]) if (!active.has(key)) { s.forced.delete(key); pruned = true; }
      if (!pruned) break;
    }
    s.result = res;
    const { trace, finish } = res;

    const rounds = [1, 2, 3, 4, 5].map((round) => {
      const matches = trace.filter((m) => m.round === round);
      const records = [...new Set(matches.map((m) => m.record))];
      return `<div class="round"><h3>Round ${round}</h3><div class="groups">${records.map((record) => {
        const inGroup = matches.filter((m) => m.record === record);
        return `<div class="group"><h4>${record}<small class="${inGroup[0].bo3 ? "bo3" : ""}">${inGroup[0].bo3 ? "BO3" : "BO1"}</small></h4>${inGroup.map(({ a, b, key, winner, chance }) =>
          `<div class="match">${[a, b].map((i) => {
            const own = i === a ? chance : 1 - chance;
            const pinned = s.forced.get(key) === i;
            return `<button data-key="${key}" data-team="${i}" data-round="${round}" class="${pinned ? "locked" : ""} ${winner === i && own < 0.5 ? "upset" : ""}"
              aria-pressed="${winner === i}" title="Click to ${pinned ? "unpin" : "pin"} a win for ${esc(state.teams[i].name)}">
              ${teamChip(i)}<span class="odds">${pct(own, 0)}${pinned ? '<span class="lock" aria-label="Pinned result">◇</span>' : ""}</span>${scoresHTML(i)}</button>`;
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
    $("scenarioScore").innerHTML = state.cards.map((card) => {
      const picks = S.flattenCard(card.slots).filter(([t]) => t >= 0);
      return `<span class="score-pill">${esc(card.name)} <b class="num">${S.hitsFor(finish, picks)}/${picks.length}</b></span>`;
    }).join("");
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
      if (f.get(key) === +team) f.delete(key); else f.set(key, +team);
      renderScenario();
      [...b.querySelectorAll("button")].find((x) => x.dataset.key === key && x.dataset.team === team)?.focus();
    });
    new ResizeObserver(drawFlow).observe($("board"));
    const roll = () => { state.single.seed = Math.floor(Math.random() * 4294967296) >>> 0; state.single.mode = "random"; state.single.forced.clear(); renderScenario(); };
    $("reroll").addEventListener("click", roll);
    $("clearPins").addEventListener("click", () => { state.single.forced.clear(); renderScenario(); });
    $("modeRandom").addEventListener("click", () => { if (state.single.mode !== "random") roll(); });
    $("modeChalk").addEventListener("click", () => { state.single.mode = "chalk"; renderScenario(); });
  }

  // ------------------------------------------------------------ many scenarios

  function scheduleMany(delay) {
    clearTimeout(state.many.timer);
    state.many.timer = setTimeout(runMany, delay);
  }

  async function runMany() {
    const m = state.many;
    const token = ++m.token;
    const { count, seed } = m;
    const prob = state.model.prob;
    const codes = new Uint8Array(count * N);
    const round1 = new Uint8Array(count);
    const rng = S.mulberry32(seed);
    const started = performance.now();
    m.running = true;
    $("run").disabled = true;
    $("status").textContent = "Simulating…";
    const CHUNK = 5000;
    for (let done = 0; done < count;) {
      const c = Math.min(CHUNK, count - done);
      S.simulateBatch(prob, c, rng, codes, done, round1);
      done += c;
      $("progress").style.width = (100 * done / count) + "%";
      await new Promise((r) => setTimeout(r));
      if (token !== m.token) return; // superseded by a newer run
    }
    m.data = { codes, round1, count, counts: S.tally(codes, N, count), cache: new Map() };
    m.running = false;
    $("run").disabled = false;
    $("status").textContent = `${count.toLocaleString("en-US")} brackets in ${Math.round(performance.now() - started)} ms · ` +
      `${Math.round(state.settings.vrsWeight * 100)}% VRS / ${Math.round((1 - state.settings.vrsWeight) * 100)}% HLTV`;
    setTimeout(() => ($("progress").style.width = "0"), 400);
    renderMany();
    updateAllCards();
  }

  function teamRows() {
    const { counts, count } = state.many.data;
    return state.teams.map((t, i) => {
      const f = counts[i].map((c) => c / count);
      return { i, seed: i + 1, name: t.name, f, qual: f[0] + f[1] + f[2] };
    });
  }

  function renderMany() {
    if (!state.many.data) return;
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
    $("insights").innerHTML =
      list("Most likely 3–0", top(by((r) => r.f[0]))) +
      list("Most likely 0–3", top(by((r) => r.f[5]))) +
      list("Safest to qualify", top(by((r) => r.qual))) +
      list("Toss-ups (qualify chance)", top(tossups));
  }

  function bindManyControls() {
    $("finishTable").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-sort]"); if (!b) return;
      const s = state.many.sort, k = b.dataset.sort;
      state.many.sort = { key: k, dir: s.key === k ? -s.dir : (k === "seed" || k === "name" ? 1 : -1) };
      renderMany();
    });
    const setCount = (n) => {
      n = Math.max(100, Math.min(1000000, Math.round(n) || 20000));
      state.many.count = n; $("count").value = n; updateModelLabels(); save(); scheduleMany(0);
    };
    $("countPresets").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setCount(+b.dataset.count); });
    $("count").addEventListener("change", (e) => setCount(+e.target.value));
    $("seed").addEventListener("change", (e) => {
      const v = Math.max(0, Math.min(4294967295, Math.round(+e.target.value) || 0));
      state.many.seed = v; e.target.value = v; save(); scheduleMany(0);
    });
    $("run").addEventListener("click", () => {
      state.many.seed = (state.many.seed + 1) >>> 0; $("seed").value = state.many.seed; save(); scheduleMany(0);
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
    const d = state.many.data;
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
    $("addCard").disabled = total >= 4;
    $("cards").classList.toggle("has-sel", !!selected);
    $("cards").innerHTML = state.cards.map((card, c) => {
      const placed = card.slots.flat().filter((t) => t >= 0).length;
      const zones = ZONES.map(({ slot, label, cls }) => `<div class="zone ${cls}" data-card="${c}" data-slot="${slot}">
        <h4>${label} <em>${card.slots[slot].filter((t) => t >= 0).length}/${S.SLOT_SIZES[slot]}</em></h4>
        <div class="slotrow">${card.slots[slot].map((team, pos) => {
          const key = `${c}:${slot}:${pos}`;
          const isSel = selected && sourceKey(selected) === key;
          const inner = team >= 0
            ? tileHTML(team, { prob: P ? P[team][slot] : null, v: P ? Math.min(1, P[team][slot] / (slot === 0 ? 0.5 : 1)) : 0,
              zc: zcolor[slot], attrs: `data-card="${c}" data-slot="${slot}" data-pos="${pos}"`, removable: true, cls: isSel ? "selected" : "" })
            : `<span class="slot-empty" aria-hidden="true">+</span>`;
          return `<div class="slot ${team >= 0 ? "filled" : ""}" data-card="${c}" data-slot="${slot}" data-pos="${pos}"
            ${team < 0 ? `tabindex="0" role="button" aria-label="${esc(card.name)}, ${label}, empty slot ${pos + 1}"` : ""}>${inner}</div>`;
        }).join("")}</div></div>`).join("");
      return `<article class="pcard" data-card="${c}">
        <header><h3>${esc(card.name)} <small class="muted num">${placed}/10</small></h3>
          <div class="toolbar"><button class="btn small" data-act="best" title="Fill with the card that maximises the average number of correct picks">Best expected</button>
          <button class="btn small" data-act="opt" title="Search for the card with the highest chance of reaching your target">Maximize chance</button>
          <button class="btn small" data-act="clear">Clear</button>
          ${total > 1 ? `<button class="btn small" data-act="delete" aria-label="Delete ${esc(card.name)}">Delete</button>` : ""}</div></header>
        <div class="zones">${zones}</div>
        <div class="cardstats">${cardStatsHTML(c)}</div></article>`;
    }).join("");

    renderCompare();
    renderStress();

    if (focusKey) {
      const el = document.querySelector(`#tab-pickem [data-card="${focusKey.split(":")[0]}"][data-slot="${focusKey.split(":")[1]}"][data-pos="${focusKey.split(":")[2]}"][tabindex]`)
        || document.querySelector(`#tab-pickem .slot[data-card="${focusKey.split(":")[0]}"][data-slot="${focusKey.split(":")[1]}"][data-pos="${focusKey.split(":")[2]}"]`);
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

  function cardStatsHTML(c) {
    const card = state.cards[c], data = state.many.data;
    const placed = card.slots.flat().filter((t) => t >= 0).length;
    if (!S.isCardValid(card.slots)) {
      const hint = `<p class="warn">${placed}/10 placed. Drop ${10 - placed} more ${10 - placed === 1 ? "team" : "teams"} to see this card’s odds.</p>`;
      if (!data || !placed) return hint;
      const P = slotProbs();
      const sofar = card.slots.reduce((sum, teams, slot) => sum + teams.reduce((s, t) => s + (t >= 0 ? P[t][slot] : 0), 0), 0);
      return hint + `<p class="muted">Expected correct so far: <b class="num">${sofar.toFixed(2)}</b></p>`;
    }
    if (!data) return `<p class="muted">Waiting for the simulation…</p>`;
    const dist = memo(data, "dist:" + slotsKey(card.slots), () => S.hitDistribution(data.codes, N, data.count, S.flattenCard(card.slots)));
    const { pAtLeast, expected } = S.cardStats(dist, data.count, state.target);
    const shares = dist.map((d) => d / data.count), max = Math.max(...shares);
    return `<div class="bigstats">
        <div class="bigstat"><b>${pct(pAtLeast)}</b><span>chance of ${state.target}+ correct</span></div>
        <div class="bigstat"><b>${expected.toFixed(2)}</b><span>expected correct picks</span></div></div>
      <div><div class="hist" role="img" aria-label="Distribution of correct picks">${shares.map((sh, k) =>
        `<div class="${k >= state.target ? "ok" : ""}" title="${k} correct: ${pct(sh)}"><i style="height:${(100 * sh / max).toFixed(1)}%"></i></div>`).join("")}</div>
        <div class="histlabels">${shares.map((_, k) => `<span>${k}</span>`).join("")}</div></div>`;
  }

  const pts = (x, d = 1) => (x >= 0 ? "+" : "−") + Math.abs(x * 100).toFixed(d);

  function renderCompare() {
    const data = state.many.data;
    const valid = state.cards.map((c, i) => ({ c, i })).filter(({ c }) => S.isCardValid(c.slots));
    const box = $("compareBody");
    if (!data || valid.length < 2) {
      box.innerHTML = `<p class="muted">Fill at least two cards to compare them on the same simulated brackets.</p>`;
      return;
    }
    const rows = [];
    for (let x = 0; x < valid.length; x++) for (let y = x + 1; y < valid.length; y++) {
      const A = valid[x].c, B = valid[y].c;
      const d = memo(data, `cmp:${slotsKey(A.slots)}|${slotsKey(B.slots)}|${state.target}`,
        () => S.pairedDifference(data.codes, N, data.count, A.slots, B.slots, state.target));
      const tied = Math.abs(d.diff) < 2 * d.se;
      const verdict = tied ? `<span class="muted">Statistically tied</span>`
        : `<b class="${d.diff > 0 ? "good" : "bad"}">${esc((d.diff > 0 ? A : B).name)} is ahead</b>`;
      rows.push(`<tr><td class="left">${esc(A.name)} vs ${esc(B.name)}</td><td class="num">${pct(d.pA)}</td><td class="num">${pct(d.pB)}</td>
        <td class="num">${pts(d.diff, 2)} pts <span class="muted">± ${(d.se * 100).toFixed(2)}</span></td><td class="left">${verdict}</td></tr>`);
    }
    box.innerHTML = `<div class="table-wrap"><table class="data cmp"><thead><tr><th class="left">Cards</th><th>First card ${state.target}+</th><th>Second card ${state.target}+</th>
      <th>Difference (paired)</th><th class="left">Verdict</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  }

  function renderStress() {
    const data = state.many.data;
    const valid = state.cards.filter((c) => S.isCardValid(c.slots));
    const table = $("stressTable");
    if (!data || !valid.length) { table.innerHTML = ""; $("stressEmpty").hidden = false; return; }
    $("stressEmpty").hidden = true;
    const results = valid.map((c) => memo(data, `r1:${slotsKey(c.slots)}|${state.target}`,
      () => S.round1Conditional(data.codes, N, data.count, data.round1, c.slots, state.target)));
    const impact = (t) => Math.max(...results.map((r) => (1 - r.rows[t].pWin) * Math.abs(r.rows[t].whenLose - r.base)));
    const order = state.teams.map((_, i) => i).sort((a, b) => impact(b) - impact(a));
    const cell = (cond, base) => `<td class="num">${pct(cond)} <small class="${cond >= base ? "good" : "bad"}">${pts(cond - base)}</small></td>`;
    const head = `<tr><th rowspan="2" class="left">Team</th><th rowspan="2" class="left">Round 1 vs</th><th rowspan="2">Wins</th>${valid.map((c, k) =>
      `<th colspan="2" class="grp">${esc(c.name)} <span class="muted">base ${pct(results[k].base)}</span></th>`).join("")}</tr>
      <tr>${valid.map(() => "<th>If wins</th><th>If loses</th>").join("")}</tr>`;
    const body = order.map((t) => {
      const r0 = results[0].rows[t];
      return `<tr><td class="left">${teamChip(t)}</td><td class="left">${teamChip(r0.opponent)}</td><td class="num">${pct(r0.pWin, 0)}</td>${results.map((res) =>
        cell(res.rows[t].whenWin, res.base) + cell(res.rows[t].whenLose, res.base)).join("")}</tr>`;
    }).join("");
    table.innerHTML = `<thead>${head}</thead><tbody>${body}</tbody>`;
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
    const root = $("tab-pickem");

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

    root.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches(".tile, .slot")) { e.preventDefault(); e.target.click(); }
    });

    $("poolMetric").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state.poolMetric = +b.dataset.metric; renderPickem();
    });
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

  async function runCardAction(btn) {
    const c = +btn.closest(".pcard").dataset.card, card = state.cards[c], data = state.many.data;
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
    if (act === "best") card.slots = best;
    else {
      const label = btn.textContent;
      btn.disabled = true; btn.textContent = "Optimizing…";
      await new Promise((r) => setTimeout(r, 30));
      const extra = S.isCardValid(card.slots) ? [card.slots.map((x) => [...x])] : [];
      card.slots = S.optimizeCard(data.codes, N, data.count, best, state.target, 200000, extra);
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
    const select = $("eventSelect");
    if (events.length > 1) {
      select.hidden = false;
      select.innerHTML = events.map((e) => `<option value="${esc(e.id)}">${esc(e.name)} · ${esc(e.stage)}</option>`).join("");
      select.addEventListener("change", () => loadEvent(select.value));
    }
    bindTabs(); bindModelControls(); bindScenarioControls(); bindManyControls(); bindPickem(); bindViewMode();
    loadEvent(events[0].id);
  }

  boot();
})();
