/* Simulations & Model page: settings, finish table, insights, sensitivity, ratings, head-to-head, about. */
(() => {
  "use strict";

  const App = window.App;
  const { S, N, $, esc, pct, signed, SWEEP, MAX_PER_WEIGHT, state, teamChip, teamLogo, save, computeAdjusts, recompute, requestMany, viewData, viewLabel } = App;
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
    const n = state.teams.length;
    const pairs = state.stage.type === "playoffs" ? S.QUARTERFINALS : [...Array(n / 2).keys()].map((i) => [i, i + n / 2]);
    SWEEP.forEach((w) => {
      const prob = S.buildModel(state.teams, { ...s, vrsWeight: w }, state.adjusts).prob;
      for (const [a, b] of pairs) fav += Math.max(prob[a][b], prob[b][a]);
    });
    fav /= SWEEP.length * pairs.length;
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
      state.eventAdjusts = {};
      state.overrides = {};
      computeAdjusts();
      renderAdjustTable();
      syncControls(); recompute();
    });
    $("adjustTable").addEventListener("change", (e) => {
      if (!e.target.classList.contains("adj")) return;
      const key = state.teams[+e.target.dataset.team].key, raw = e.target.value.trim(), v = Number(raw);
      if (e.target.dataset.scope === "stage" && raw === "") delete state.overrides[key];
      else if (raw !== "" && Number.isFinite(v) && v >= -600 && v <= 600) (e.target.dataset.scope === "stage" ? state.overrides : state.eventAdjusts)[key] = v;
      computeAdjusts(); renderAdjustTable(); recompute();
    });
    $("adjustTable").addEventListener("click", (e) => {
      const btn = e.target.closest(".clear-override"); if (!btn) return;
      delete state.overrides[state.teams[+btn.dataset.team].key];
      computeAdjusts(); renderAdjustTable(); recompute();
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
        if (state.builderHidden) { state.builderHidden = false; App.applyBuilderState(); }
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
      <th title="VRS signal in Elo points vs field average">VRS signal</th><th title="HLTV signal in Elo points vs field average">HLTV signal</th></tr></thead><tbody>` +
      state.teams.map((t, i) => `<tr><td class="seed num">${i + 1}</td><td>${teamChip(i)}</td><td class="num">${t.vrs}</td><td class="num">${t.hltv}</td>
        <td class="num" id="rv${i}"></td><td class="num" id="rh${i}"></td></tr>`).join("") + "</tbody>";
    renderAdjustTable();
  }

  function renderAdjustTable() {
    const label = esc(state.stage.label);
    $("adjustTable").innerHTML = `<thead><tr><th>Team</th><th title="Applies in every stage of the event">Event-wide</th>
      <th title="Overrides the event-wide value in ${label} only">${label} only</th><th>In effect</th></tr></thead><tbody>` +
      state.teams.map((t, i) => {
        const eventWide = t.key in state.eventAdjusts ? state.eventAdjusts[t.key] : t.adjust || 0;
        const hasOverride = t.key in state.overrides;
        return `<tr class="${hasOverride ? "has-override" : ""}"><td>${teamChip(i)}</td>
          <td><input class="adj num" data-scope="event" data-team="${i}" type="number" min="-600" max="600" step="1" value="${eventWide}" aria-label="Event-wide adjustment for ${esc(t.name)}"></td>
          <td class="override-cell"><input class="adj num" data-scope="stage" data-team="${i}" type="number" min="-600" max="600" step="1" value="${hasOverride ? state.overrides[t.key] : ""}" placeholder="—" aria-label="${label} override for ${esc(t.name)}">
            ${hasOverride ? `<button class="iconbtn clear-override" data-team="${i}" title="Clear the ${label} override" aria-label="Clear the ${label} override for ${esc(t.name)}">×</button>` : ""}</td>
          <td class="num"><b>${signed(state.adjusts[i])}</b></td></tr>`;
      }).join("") + "</tbody>";
  }

  function updateRatings() {
    const m = state.model;
    state.teams.forEach((_, i) => {
      $("rv" + i).textContent = signed(S.natsToElo(m.vrsNats[i]));
      $("rh" + i).textContent = signed(S.natsToElo(m.hltvNats[i]));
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

  function teamRows() {
    const { counts, count } = viewData();
    return state.teams.map((t, i) => {
      const f = counts[i].map((c) => c / count);
      return { i, seed: i + 1, name: t.name, f, qual: f[0] + f[1] + f[2] };
    });
  }

  /** Playoffs: chance to win the quarterfinal, reach the final and win the title, per team. */
  function renderPlayoffOdds() {
    const { counts, count } = viewData();
    const rows = state.teams.map((t, i) => {
      const c = counts[i].map((x) => x / count);
      return { i, qf: c[1] + c[2] + c[3], final: c[2] + c[3], title: c[3] };
    }).sort((a, b) => b.title - a.title || a.i - b.i);
    const max = { qf: Math.max(...rows.map((r) => r.qf)) || 1, final: Math.max(...rows.map((r) => r.final)) || 1, title: Math.max(...rows.map((r) => r.title)) || 1 };
    const cell = (p, k) => (p < 0.0005 ? `<td class="heat zero num">–</td>` : `<td class="heat num good" style="--v:${(p / max[k]).toFixed(2)}">${pct(p)}</td>`);
    $("finishTable").innerHTML = `<thead><tr><th>#</th><th>Team</th><th>Win quarterfinal</th><th>Reach final</th><th>Win title</th></tr></thead><tbody>` +
      rows.map((r) => `<tr><td class="seed num">${r.i + 1}</td><td>${teamChip(r.i)}</td>${cell(r.qf, "qf")}${cell(r.final, "final")}${cell(r.title, "title")}</tr>`).join("") + "</tbody>";
  }

  function renderMany() {
    if (!state.many.data) return;
    $("finishView").textContent = viewLabel();
    if (state.many.data.type === "playoffs") { renderPlayoffOdds(); renderSensitivity(); return; }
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
    const qual = d.type === "playoffs" ? (run) => run.counts.map((c) => c[3] / run.count)
      : (run) => run.counts.map((c) => (c[0] + c[1] + c[2]) / run.count);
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

  Object.assign(App, { renderPlayoffOdds, syncControls, updateModelLabels, bindModelControls, buildRatingsTable, renderAdjustTable, updateRatings, renderMatchup, renderMatrix, renderAbout, teamRows, renderMany, renderSensitivity, bindManyControls });
})();
