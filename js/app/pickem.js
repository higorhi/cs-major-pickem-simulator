/* Pick’Em panel: pool, card builder (drag & drop), card stats and the cards-across-VRS-weights chart. */
(() => {
  "use strict";

  const App = window.App;
  const { S, N, $, esc, pct, SWEEP, CARD_COLORS, state, scoresHTML, teamLogo, save, viewData, weightLabel, setView, activeResults } = App;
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

  function tileHTML(team, { prob = null, v = 0, zc = "", attrs = "", chips = "", removable = false, cls = "", focusable = true, decided = "open" } = {}) {
    const name = state.teams[team].name;
    return `<div class="tile ${cls}" ${focusable ? 'tabindex="0" role="button"' : ""} data-team="${team}" ${attrs} style="--v:${v.toFixed(2)};${zc}"
      aria-label="${esc(name)}${prob !== null ? ", " + pct(prob, 0) : ""}" title="${esc(name)}${prob !== null ? " · " + pct(prob, 1) : ""}">
      <span class="tlogo">${teamLogo(team)}</span>
      <span class="tprob num">${decided === "correct" ? "hit" : decided === "wrong" ? "missed" : prob !== null ? pct(prob, 0) : "&nbsp;"}</span>${scoresHTML(team, "tscores")}${chips}
      ${removable ? `<button class="remove" aria-label="Remove ${esc(name)} from the card" title="Remove">×</button>` : ""}</div>`;
  }

  const ICON_ERASER = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>`;
  const ICON_TRASH = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;

  function maximizeHTML(card, c) {
    const t = state.target;
    return `<div class="maxctl" role="group" aria-label="Fill ${esc(card.name)} automatically">
      <button class="btn small" data-act="max" title="Replace this card with the best one for the goal on the right, using the odds at picks lock">Maximize</button>
      <select class="goal" aria-label="What to maximize">
        <option value="p" ${state.maxGoal === "p" ? "selected" : ""}>chance of ${t}+ right</option>
        <option value="exp" ${state.maxGoal === "exp" ? "selected" : ""}>number of right picks</option>
      </select>
      <span class="tip" tabindex="0" aria-describedby="tip-${c}"><span class="tipicon" aria-hidden="true">?</span>
        <span class="tipbox" role="tooltip" id="tip-${c}">
          <b>Chance of ${t}+ right</b> finds the card most likely to reach your target of ${t} correct picks, which is what the Pick’Em challenge asks for. It scores cards on the simulated brackets, so it accounts for picks that rise and fall together.
          <b>Number of right picks</b> finds the card with the highest average number of correct picks, judging each pick on its own.
          <span class="muted">Both use the odds at picks lock (no results of this stage, like in the game) with the “Odds from” setting, and replace this card.</span>
        </span></span>
    </div>`;
  }

  const sourceKey = (src) => (src ? (src.type === "pool" ? `pool:${src.team}` : `${src.card}:${src.slot}:${src.pos}`) : "");

  /** Panel mode classes, lock note and the Edit picks button for the current stage and viewing point. */
  function renderMode() {
    const mode = App.cardModeNow(), panel = $("pickemPanel");
    panel.classList.toggle("mode-build", mode === "build");
    panel.classList.toggle("mode-tracking", mode === "tracking");
    panel.classList.toggle("mode-edit", mode === "edit");
    const locked = App.stageLocked();
    const date = state.stage.startDate ? new Date(state.stage.startDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "the stage start";
    $("pickemHelp").hidden = mode !== "build" || locked;
    $("editPicks").hidden = false;
    $("editPicks").textContent = mode === "tracking" ? "Edit picks" : "Done editing";
    $("lockNote").hidden = !locked && mode !== "tracking";
    $("lockNote").innerHTML = !locked ? `<span class="lock-badge open">Open</span> Picks lock when the stage starts (${esc(date)}).`
      : mode === "tracking" ? `<span class="lock-badge">Locked ${esc(date)}</span> Tracking your picks as results come in.`
      : mode === "edit" ? `<span class="lock-badge">Locked ${esc(date)}</span> In the game these picks are locked; editing here is for exploring.`
      : `<span class="lock-badge">Picks lock</span> Odds before any result of this stage, as when picks were made.`;
    return mode;
  }

  /** Headline chances count to their new value. */
  function animateHeadlines() {
    document.querySelectorAll("#cards .countup").forEach((el) => {
      const c = el.dataset.card, to = Number(el.dataset.to);
      el.dataset.value = String(state.countLast[c] ?? to);
      App.countTo(el, to, (v) => pct(v));
      state.countLast[c] = to;
    });
  }

  /** The card being worked on: the last one touched, else the first with empty picks. */
  function activeCard() {
    if (state.activeCard != null && state.cards[state.activeCard]) return state.activeCard;
    const i = state.cards.findIndex((c) => !App.cardComplete(c));
    return i < 0 ? 0 : i;
  }
  const setActiveCard = (c) => { if (Number.isInteger(c) && state.cards[c]) state.activeCard = c; };

  /** True while a card name is being typed: redraws wait until the field loses focus. */
  const renamingNow = () => !!document.activeElement?.matches?.("#cards input.card-name");
  let deferredRender = false;

  function renderPickem() {
    if (drag.active) return;
    if (renamingNow()) { deferredRender = true; return; }
    renderMode();
    if (state.stage.type === "playoffs") { App.renderPlayoffCards(); animateHeadlines(); App.renderTrend?.(); return; }
    const P = slotProbs();
    const metric = state.poolMetric;
    const zcolor = ["--zc:var(--good)", "--zc:var(--accent)", "--zc:var(--bad)"];

    // Pool
    document.querySelectorAll("#poolMetric button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.metric === metric)));
    const order = state.teams.map((_, i) => i);
    if (P) order.sort((a, b) => P[b][metric] - P[a][metric] || a - b);
    const metricMax = P ? Math.max(...P.map((p) => p[metric])) || 1 : 1;
    const active = activeCard();
    const onActive = new Set(state.cards[active] ? state.cards[active].slots.flat() : []);
    $("poolTiles").innerHTML = order.map((i) => {
      const chips = state.cards.map((c) => c.slots.flat().includes(i) ? `<i class="chip-card" title="On ${esc(c.name)}">${esc(App.cardTag(c))}</i>` : "").join("");
      const isSel = selected?.type === "pool" && selected.team === i;
      const placed = onActive.has(i);
      return tileHTML(i, { prob: P ? P[i][metric] : null, v: P ? P[i][metric] / metricMax : 0, zc: zcolor[metric],
        chips: (chips ? `<span class="chips">${chips}</span>` : "") + (placed ? `<span class="placed-mark" title="Already on ${esc(state.cards[active].name)}">✓</span>` : ""),
        cls: [isSel ? "selected" : "", placed ? "placed" : ""].join(" ") });
    }).join("");
    $("poolActive").textContent = state.cards[active] ? `Dimmed teams are already on ${state.cards[active].name}.` : "";
    $("pool").classList.toggle("has-sel", !!selected);
    $("poolHint").textContent = P ? `Tile shows each team’s chance of ${S.SLOT_LABELS[metric]}. Sorted high to low.` : "Waiting for the simulation…";

    // Cards
    const total = state.cards.length;
    const rec = activeResults().size ? App.realRecords() : null;
    $("addCard").disabled = total >= App.MAX_CARDS;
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
            ? tileHTML(team, { prob: P ? P[team][slot] : null, decided: status, v: P ? Math.min(1, P[team][slot] / (slot === 0 ? 0.5 : 1)) : 0,
              zc: zcolor[slot], attrs: `data-card="${c}" data-slot="${slot}" data-pos="${pos}"`, removable: true,
              cls: [isSel ? "selected" : "", status !== "open" ? "pick-" + status : ""].join(" "), chips: mark })
            : `<span class="slot-empty" aria-hidden="true">+</span>`;
          return `<div class="slot ${team >= 0 ? "filled" : ""}" data-card="${c}" data-slot="${slot}" data-pos="${pos}"
            ${team < 0 ? `tabindex="0" role="button" aria-label="${esc(card.name)}, ${label}, empty slot ${pos + 1}"` : ""}>${inner}</div>`;
        }).join("")}</div></div>`).join("");
      return `<article class="pcard ${c === activeCard() && total > 1 ? "active" : ""}" data-card="${c}">
        <header>
          <h3><i class="swatch-dot" style="background:${CARD_COLORS[c % CARD_COLORS.length]}"></i>${App.cardNameInput(card, c)}${placed < 10 ? ` <small class="muted num">${placed}/10</small>` : ""}</h3>
          <div class="cstats">${cardStatsHTML(c)}</div>
          <div class="toolbar">${S.isCardValid(card.slots) ? "" : maximizeHTML(card, c)}
          <button class="iconbtn" data-act="clear" title="Clear all picks on ${esc(card.name)}" aria-label="Clear ${esc(card.name)}">${ICON_ERASER}</button>
          ${total > 1 ? `<button class="iconbtn danger" data-act="delete" title="Delete ${esc(card.name)}" aria-label="Delete ${esc(card.name)}">${ICON_TRASH}</button>` : ""}</div>
        </header>
        <div class="zones">${zones}</div></article>`;
    }).join("");

    renderSweep();
    animateHeadlines();
    if (App.renderTrend) App.renderTrend();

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
    let scen = "";
    if (activeResults().size) {
      const { wins, losses } = App.realRecords();
      const prog = S.cardProgress(card.slots, wins, losses);
      const reached = prog.correct >= state.target;
      scen = `<div class="bigstat real ${reached ? "reached" : ""}"><span class="progress-line"><b class="pl-right">${prog.correct}</b> right <b class="pl-wrong">${prog.wrong}</b> wrong <b class="pl-open">${prog.open}</b> open</span><span>${reached ? "target reached" : "so far"}</span></div>`;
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
    const vp = App.viewingPoint(), last = state.stage.type === "playoffs" ? 3 : 5;
    const at = vp === 0 ? "at picks lock" : vp === last ? "final result" : App.timelinePointLabel(vp).replace(/^./, (x) => x.toLowerCase());
    return `<div class="bigstat lead"><b class="num countup" data-card="${c}" data-to="${pAtLeast}">${pct(pAtLeast)}</b><span>chance of ${state.target}+ right · ${at}</span></div>
      <div class="trend" data-card="${c}" aria-label="Chance over time"></div>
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
    App.renderBacktest();
    const playoffs = state.stage.type === "playoffs";
    document.querySelectorAll("#sweepMetric button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.metric === state.sweepMetric));
      b.textContent = b.dataset.metric === "p" ? (playoffs ? "Chance of all three goals" : "Chance of target+") : "Expected correct";
    });
    const verdict = (html) => { $("sweepVerdict").innerHTML = html; };
    if (!state.many.data || (state.many.data.type === "playoffs") !== playoffs) { box.innerHTML = `<p class="muted">Waiting for the simulation…</p>`; verdict(""); return; }
    const stats = playoffs ? App.playoffSweepStats() : sweepStats();
    if (!stats.cards.length) { box.innerHTML = `<p class="muted">Complete a card to see how it holds up across VRS weights.</p>`; verdict("Complete a card to find out"); return; }
    verdict(stats.cards.length > 1 ? sweepSummary(stats)
      : (() => { const v = stats.cols.slice(0, SWEEP.length).map((c) => c.values[0]); const lo = Math.min(...v), hi = Math.max(...v);
        return `${esc(stats.cards[0].card.name)}: ${state.sweepMetric === "p" ? pct(lo, 0) + "–" + pct(hi, 0) : lo.toFixed(2) + "–" + hi.toFixed(2)} from HLTV-only to VRS-only`; })());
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
    const svg = `<svg class="sweepchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${byP ? (playoffs ? "Chance of all three playoff goals" : `Chance of ${state.target}+ correct`) : "Expected correct picks"} per card at each VRS weight">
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

  function updateAllCards() { renderPickem(); App.renderScenario(); }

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
    save(); renderPickem(); App.renderScenario();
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
      if (!tile || e.target.closest(".remove") || root.classList.contains("mode-tracking")) return;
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
        if (target && target.card != null) setActiveCard(target.card);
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
      if (target.card != null) setActiveCard(target.card);
      if (!applyDrop(src, target)) renderPickem(); else commit(true);
    });

    root.addEventListener("change", (e) => {
      if (!e.target.matches("select.goal")) return;
      state.maxGoal = e.target.value;
      try { localStorage.setItem("major-sim:maxGoal", state.maxGoal); } catch { /* ignore */ }
      document.querySelectorAll("select.goal").forEach((sel) => { sel.value = state.maxGoal; });
    });
    try { state.maxGoal = localStorage.getItem("major-sim:maxGoal") === "exp" ? "exp" : "p"; } catch { /* ignore */ }

    root.addEventListener("pointerdown", (e) => {
      const card = e.target.closest(".pcard");
      if (card && !root.classList.contains("mode-tracking") && +card.dataset.card !== activeCard()) {
        setActiveCard(+card.dataset.card);
        if (!e.target.closest(".tile, button, select, input")) renderPickem();
      }
    }, true);
    root.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches(".tile, .slot")) { e.preventDefault(); e.target.click(); }
    });

    $("poolMetric").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state.poolMetric = +b.dataset.metric; renderPickem();
    });
    for (const id of ["oddsView", "oddsViewLab"]) {
      $(id).innerHTML = `<option value="avg">Average of all weights</option>` +
        SWEEP.map((w, k) => `<option value="${k}">${weightLabel(w)}</option>`).join("");
      $(id).addEventListener("change", (e) => setView(e.target.value === "avg" ? "avg" : +e.target.value));
    }
    $("sweep").addEventListener("click", (e) => {
      const v = e.target.closest("button[data-view]");
      if (v) { setView(v.dataset.view === "avg" ? "avg" : +v.dataset.view); return; }
      const mb = e.target.closest("#sweepMetric button");
      if (mb) { state.sweepMetric = mb.dataset.metric; renderSweep(); }
    });
    $("target").addEventListener("change", (e) => {
      state.target = Math.max(1, Math.min(10, Math.round(+e.target.value) || 5)); e.target.value = state.target;
      renderPickem(); save();
    });
    // Renaming: the card title is an input; Enter or leaving it saves, Escape restores.
    $("cards").addEventListener("keydown", (e) => {
      if (!e.target.matches("input.card-name")) return;
      if (e.key === "Enter") e.target.blur();
      if (e.key === "Escape") { e.target.value = state.cards[+e.target.dataset.card].name; e.target.blur(); }
    });
    $("cards").addEventListener("focusout", (e) => {
      if (!e.target.matches("input.card-name") || !deferredRender) return;
      deferredRender = false;
      setTimeout(renderPickem); // after the change event, if any
    });
    $("cards").addEventListener("change", (e) => {
      if (!e.target.matches("input.card-name")) return;
      const card = state.cards[+e.target.dataset.card];
      const name = e.target.value.trim().replace(/\s+/g, " ").slice(0, 24);
      if (!name) { e.target.value = card.name; return; }
      card.name = name;
      save(); renderPickem(); App.renderScenario();
    });
    $("editPicks").addEventListener("click", () => {
      state.editing[state.stage.id] = !App.isEditing();
      renderPickem();
    });
    $("addCard").addEventListener("click", () => {
      if (state.cards.length >= App.MAX_CARDS) return;
      const used = new Set(state.cards.map((c) => c.name));
      const letter = "ABCDEFGH".split("").find((l) => !used.has("Card " + l)) || String(state.cards.length + 1);
      state.cards.push(state.stage.type === "playoffs" ? App.emptyPlayoffCard("Card " + letter)
        : { name: "Card " + letter, slots: [[-1, -1], new Array(6).fill(-1), [-1, -1]] });
      $("addCard").disabled = state.cards.length >= App.MAX_CARDS;
      commit(true);
    });
  }

  async function runCardAction(btn) {
    setActiveCard(+btn.closest(".pcard").dataset.card);
    if (state.stage.type === "playoffs") { App.playoffCardAction(btn); return; }
    const c = +btn.closest(".pcard").dataset.card, card = state.cards[c];
    const act = btn.dataset.act;
    selected = null;
    if (act === "clear") { card.slots = [[-1, -1], new Array(6).fill(-1), [-1, -1]]; commit(true); return; }
    if (act === "delete") {
      state.cards.splice(c, 1);
      $("addCard").disabled = false;
      commit(true); return;
    }
    // Maximize only knows what a player knew when picks locked: start-of-stage simulations.
    const label0 = btn.textContent;
    btn.disabled = true; btn.textContent = "Simulating…";
    const data = await App.lockViewData();
    btn.disabled = false; btn.textContent = label0;
    if (!data) return;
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

  Object.assign(App, { activeCard, setActiveCard, renderMode, animateHeadlines, ZONES, drag, slotProbs, tileHTML, ICON_ERASER, ICON_TRASH, maximizeHTML, sourceKey, renderPickem, memo, slotsKey, scenarioScore, cardStatsHTML, sweepStats, sweepSummary, renderSweep, updateAllCards, applyDrop, commit, targetFromElement, sourceFromTile, endDrag, bindPickem, runCardAction });
})();
