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
    single: { seed: DEFAULT_SEED, mode: "random", forced: new Map(), result: null, flow: [], focused: null },
    many: { count: 20000, seed: DEFAULT_SEED, token: 0, running: false, data: null, sort: { key: "qual", dir: -1 }, timer: 0 },
    cards: [],
    target: 5,
    matrixFmt: "bo1",
    matchup: { a: 0, b: 1 },
  };

  // ------------------------------------------------------------ shared helpers

  function teamChip(i) {
    const t = state.teams[i];
    return `<span class="team"><img class="logo" src="${esc(t.logo)}" alt="" decoding="async" referrerpolicy="no-referrer">` +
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
    state.single = { seed: DEFAULT_SEED, mode: "random", forced: new Map(), result: null, flow: [], focused: null };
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
    buildCards();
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
              ${teamChip(i)}<span class="odds">${pct(own, 0)}${pinned ? '<span class="lock" aria-label="Pinned result">◇</span>' : ""}</span></button>`;
          }).join("")}</div>`).join("")}</div>`;
      }).join("")}</div></div>`;
    }).join("");

    const byFinish = S.FINISHES.map(() => []);
    finish.forEach((code, team) => byFinish[code].push(team));
    const results = `<div class="round"><h3>Result</h3><div class="groups">${S.FINISHES.map((label, code) =>
      `<div class="group ${code < 3 ? "qualified" : "eliminated"}"><h4>${label}<small>${code < 3 ? "QUALIFIED" : "OUT"}</small></h4>${byFinish[code].map((i) =>
        `<div class="endpoint" tabindex="0" data-team="${i}" data-round="6">${teamChip(i)}<span class="pickbadges">${cardBadgesFor(i, finish)}</span></div>`).join("")}</div>`).join("")}</div></div>`;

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
    drawFlow();

    $("scenarioSeed").textContent = s.mode === "chalk" ? "Every favourite wins" : `Bracket seed ${s.seed}`;
    $("modeRandom").setAttribute("aria-pressed", String(s.mode === "random"));
    $("modeChalk").setAttribute("aria-pressed", String(s.mode === "chalk"));
    $("reroll").disabled = s.mode === "chalk";
    $("scenarioScore").innerHTML = state.cards.map((card) => {
      const picks = S.flattenCard(card.slots).filter(([t]) => t >= 0);
      return `<span class="score-pill">${esc(card.name)} <b class="num">${S.hitsFor(finish, picks)}/${picks.length}</b></span>`;
    }).join("");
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
    for (const { team, from, to, win } of state.single.flow) {
      const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      const x1 = a.right - bounds.left, y1 = a.top + a.height / 2 - bounds.top;
      const x2 = b.left - bounds.left, y2 = b.top + b.height / 2 - bounds.top;
      const mid = (x1 + x2) / 2, on = focused === team;
      ctx.globalAlpha = focused === null ? 0.34 : on ? 0.98 : 0.07;
      ctx.strokeStyle = ctx.fillStyle = win ? "#35c98a" : "#f0687a";
      ctx.lineWidth = on ? 2.4 : 1.2;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.bezierCurveTo(mid, y1, mid, y2, x2 - 2, y2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x2 - 1, y2); ctx.lineTo(x2 - 6, y2 - 3); ctx.lineTo(x2 - 6, y2 + 3); ctx.fill();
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
    $("reroll").addEventListener("click", () => { state.single.seed = (state.single.seed + 1) >>> 0; state.single.forced.clear(); renderScenario(); });
    $("clearPins").addEventListener("click", () => { state.single.forced.clear(); renderScenario(); });
    $("modeRandom").addEventListener("click", () => { state.single.mode = "random"; renderScenario(); });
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
    const rng = S.mulberry32(seed);
    const started = performance.now();
    m.running = true;
    $("run").disabled = true;
    $("status").textContent = "Simulating…";
    const CHUNK = 5000;
    for (let done = 0; done < count;) {
      const c = Math.min(CHUNK, count - done);
      S.simulateBatch(prob, c, rng, codes, done);
      done += c;
      $("progress").style.width = (100 * done / count) + "%";
      await new Promise((r) => setTimeout(r));
      if (token !== m.token) return; // superseded by a newer run
    }
    m.data = { codes, count, counts: S.tally(codes, N, count) };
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

  // ------------------------------------------------------------ Pick'Em cards

  function buildCards() {
    $("cards").innerHTML = state.cards.map((card, c) => `<article class="pcard" data-card="${c}">
      <header><h3>${esc(card.name)}</h3>
        <div class="toolbar"><button class="btn small" data-act="best" title="Maximise the average number of correct picks">Best expected</button>
        <button class="btn small" data-act="opt" title="Search for the card with the highest chance of reaching the target">Maximize chance</button></div></header>
      ${S.SLOT_SIZES.map((size, slot) => `<div class="slotgroup"><h4>${S.SLOT_LABELS[slot]} <em>${size} ${size === 1 ? "pick" : "picks"}</em></h4>
        <div class="picks">${Array.from({ length: size }, (_, pos) => `<div class="pick" data-slot="${slot}" data-pos="${pos}">
          <span class="team logoholder"></span>
          <select data-card="${c}" data-slot="${slot}" data-pos="${pos}" aria-label="${esc(card.name)}, ${S.SLOT_LABELS[slot]}, pick ${pos + 1}">
            <option value="-1">Choose…</option>${state.teams.map((t, i) => `<option value="${i}">${esc(t.name)}</option>`).join("")}</select>
          <span class="p"></span></div>`).join("")}</div></div>`).join("")}
      <div class="cardstats" id="cardStats${c}"></div></article>`).join("");
    state.cards.forEach((_, c) => updateCard(c));
  }

  function updateAllCards() { state.cards.forEach((_, c) => updateCard(c)); renderScenario(); }

  function updateCard(c) {
    const card = state.cards[c], root = document.querySelector(`.pcard[data-card="${c}"]`);
    if (!root) return;
    const data = state.many.data;
    const P = data ? S.slotProbabilities(data.counts, data.count) : null;
    const chosen = card.slots.flat().filter((t) => t >= 0);
    root.querySelectorAll(".pick").forEach((pickEl) => {
      const slot = +pickEl.dataset.slot, pos = +pickEl.dataset.pos, team = card.slots[slot][pos];
      pickEl.querySelector("select").value = team;
      pickEl.querySelector(".logoholder").innerHTML = team >= 0 ? teamLogo(team) : "";
      pickEl.querySelector(".p").textContent = team >= 0 && P ? pct(P[team][slot], 0) : "";
      pickEl.classList.toggle("dup", team >= 0 && chosen.filter((t) => t === team).length > 1);
    });
    const box = $("cardStats" + c);
    if (!S.isCardValid(card.slots)) { box.innerHTML = `<p class="warn">Pick 10 different teams to score this card.</p>`; return; }
    if (!data) { box.innerHTML = `<p class="muted">Waiting for the simulation…</p>`; return; }
    const dist = S.hitDistribution(data.codes, N, data.count, S.flattenCard(card.slots));
    const { pAtLeast, expected } = S.cardStats(dist, data.count, state.target);
    const shares = dist.map((d) => d / data.count), max = Math.max(...shares);
    box.innerHTML = `<div class="bigstats">
        <div class="bigstat"><b>${pct(pAtLeast)}</b><span>chance of ${state.target}+ correct</span></div>
        <div class="bigstat"><b>${expected.toFixed(2)}</b><span>expected correct picks</span></div></div>
      <div><div class="hist" role="img" aria-label="Distribution of correct picks">${shares.map((sh, k) =>
        `<div class="${k >= state.target ? "ok" : ""}" title="${k} correct: ${pct(sh)}"><i style="height:${(100 * sh / max).toFixed(1)}%"></i></div>`).join("")}</div>
        <div class="histlabels">${shares.map((_, k) => `<span>${k}</span>`).join("")}</div></div>`;
  }

  function bindCardControls() {
    $("cards").addEventListener("change", (e) => {
      const sel = e.target.closest("select[data-card]"); if (!sel) return;
      const c = +sel.dataset.card;
      state.cards[c].slots[+sel.dataset.slot][+sel.dataset.pos] = +sel.value;
      updateCard(c); renderScenario(); save();
    });
    $("cards").addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-act]"); if (!btn) return;
      const data = state.many.data;
      if (!data) { $("status").textContent = "Run a simulation first."; return; }
      const c = +btn.closest(".pcard").dataset.card, card = state.cards[c];
      const best = S.bestExpectedCard(S.slotProbabilities(data.counts, data.count));
      if (btn.dataset.act === "best") card.slots = best;
      else {
        const label = btn.textContent;
        btn.disabled = true; btn.textContent = "Optimizing…";
        await new Promise((r) => setTimeout(r, 30));
        const starts = [best];
        if (S.isCardValid(card.slots)) starts.push(card.slots.map((s) => [...s]));
        const score = (slots) => S.cardStats(S.hitDistribution(data.codes, N, data.count, S.flattenCard(slots)), data.count, state.target).pAtLeast;
        const candidates = starts.map((st) => S.optimizeCard(data.codes, N, data.count, st, state.target));
        card.slots = candidates.sort((x, y) => score(y) - score(x))[0];
        btn.disabled = false; btn.textContent = label;
      }
      updateCard(c); renderScenario(); save();
    });
    $("target").addEventListener("change", (e) => {
      state.target = Math.max(1, Math.min(10, Math.round(+e.target.value) || 5)); e.target.value = state.target;
      state.cards.forEach((_, c) => updateCard(c)); save();
    });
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
    bindTabs(); bindModelControls(); bindScenarioControls(); bindManyControls(); bindCardControls();
    loadEvent(events[0].id);
  }

  boot();
})();
