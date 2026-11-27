/* Scenario page for Swiss stages: single bracket, real results entry, flow ribbons. */
(() => {
  "use strict";

  const App = window.App;
  const { S, N, $, esc, pct, state, scoresHTML, teamChip, save, requestMany, activeResults } = App;
  // ------------------------------------------------------------ real results

  const seriesRule = () => state.stage.series;

  /** Drops real results whose pairing is no longer settled; returns how many were removed. */
  function settleResults() {
    const { kept, removed, openRound } = state.stage.type === "playoffs" ? S.settleBracket(state.results)
      : S.settleFixed(state.teams.map(() => state.teams.map(() => 0.5)), state.results, seriesRule());
    state.results = kept;
    state.single.openRound = openRound;
    return removed;
  }

  /** Real W-L per team from the settled real results. */
  function realRecords() {
    const wins = new Array(N).fill(0), losses = new Array(N).fill(0);
    for (const [key, winner] of activeResults()) {
      const [, a, b] = key.split(":").map(Number);
      wins[winner]++; losses[winner === a ? b : a]++;
    }
    return { wins, losses };
  }

  function setRealResult(key, team) {
    if (state.shippedResults.has(key)) {
      state.single.notice = "That result comes with the event data and cannot be changed here.";
      renderScenario();
      return;
    }
    if (state.results.get(key) === team) state.results.delete(key); else state.results.set(key, team);
    state.single.forced.delete(key);
    const removed = settleResults();
    state.single.notice = removed ? `Cleared ${removed} later real ${removed === 1 ? "result" : "results"} whose pairing no longer exists.` : "";
    save();
    renderScenario();
    App.renderPickem();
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
    if (state.stage.type === "playoffs") { App.renderPlayoffScenario(); return; }
    const s = state.single;
    let res;
    for (let guard = 0; guard < 10; guard++) {
      const fixed = activeResults();
      res = S.runScenario(state.model.prob, { seed: s.seed, forced: s.forced, fixed, series: seriesRule(), mode: s.mode });
      const active = new Set(res.trace.map((m) => m.key));
      let pruned = false;
      for (const key of [...s.forced.keys()]) if (!active.has(key) || fixed.has(key)) { s.forced.delete(key); pruned = true; }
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

    renderScenarioToolbar($("bracket"));
    document.querySelectorAll(".scen-score").forEach((el) => { el.textContent = App.scenarioScore(state.cards[+el.dataset.card]); });
  }

  /** Mode buttons, real-results note, warnings and replay controls shared by the Swiss and playoff brackets. */
  function renderScenarioToolbar(bracketEl) {
    const s = state.single, realMode = s.entry === "real";
    const playoffs = state.stage.type === "playoffs", lastRound = playoffs ? 3 : 5;
    const roundName = (r) => (playoffs ? ["the quarterfinals", "the semifinals", "the grand final"][r - 1] : `round ${r}`);
    $("scenarioSeed").textContent = s.mode === "chalk"
      ? "Every match goes to the team the model favors (the highest win chance shown)."
      : `Each match is a weighted coin flip using the win chances shown. Draw #${s.seed}.`;
    $("modeRandom").setAttribute("aria-pressed", String(s.mode === "random"));
    $("modeChalk").setAttribute("aria-pressed", String(s.mode === "chalk"));
    $("reroll").textContent = s.mode === "random" ? "Roll another draw" : "Roll a sampled draw";
    document.querySelectorAll("#entryMode button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.entry === s.entry)));
    bracketEl.classList.toggle("real-entry", realMode);
    const n = state.results.size;
    const progress = n ? `${n} of ${state.stage.totalMatches} matches are real results${s.openRound <= lastRound ? ` · ${roundName(s.openRound)} in progress` : " · stage complete"}.` : "No real results yet.";
    $("resultsNote").textContent = [progress, realMode ? `Click a team in ${roundName(Math.min(s.openRound, lastRound))} or earlier to mark the real winner.` : "", s.notice].filter(Boolean).join(" ");
    $("dataWarnings").hidden = !state.dataWarnings.length;
    $("dataWarnings").innerHTML = state.dataWarnings.map((w) => `<div>⚠ ${esc(w)}</div>`).join("");
    $("clearReal").hidden = !App.ownResults().size;
    // Replay: before the first round … after the last complete round, then latest.
    const lastComplete = Math.min(lastRound, s.openRound - 1);
    const points = n ? [...Array(lastComplete).keys()] : [];
    const short = (r) => (playoffs ? ["QF", "SF", "Final"][r - 1] : "R" + r);
    $("replay").hidden = !points.length;
    $("replay").innerHTML = points.length ? `<span class="replay-label">Replay</span>` + points.map((r) =>
      `<button data-replay="${r}" aria-pressed="${state.replay === r}" title="${r ? `Show the stage after ${roundName(r)}; later rounds are simulated` : "Show the stage before any result; everything is simulated"}">${r ? "After " + short(r) : "Start"}</button>`).join("") +
      `<button data-replay="latest" aria-pressed="${state.replay == null}" title="All real results">Latest</button>` : "";
    bracketEl.classList.toggle("replaying", state.replay != null);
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
        if (state.replay != null) { state.single.notice = "Return the replay to “Latest” to change real results."; renderScenario(); return; }
        if (+btn.dataset.round > state.single.openRound) return;
        setRealResult(key, +team);
      } else {
        if (activeResults().has(key)) return;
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
    $("replay").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-replay]"); if (!btn) return;
      state.replay = btn.dataset.replay === "latest" ? null : +btn.dataset.replay;
      state.single.notice = "";
      renderScenario(); App.renderPickem(); requestMany(0);
    });
    $("entryMode").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-entry]"); if (!btn) return;
      state.single.entry = btn.dataset.entry; state.single.notice = ""; renderScenario();
    });
    $("clearReal").addEventListener("click", () => {
      const own = App.ownResults().size;
      if (!confirm(`Remove the ${own} real ${own === 1 ? "result" : "results"} you entered for this stage?`)) return;
      state.results = new Map(state.shippedResults); state.single.notice = ""; save(); renderScenario(); App.renderPickem(); requestMany(0);
    });
  }

  Object.assign(App, { seriesRule, renderScenarioToolbar, settleResults, realRecords, setRealResult, cardBadgesFor, renderScenario, drawRibbon, drawFlow, highlightTeam, bindScenarioControls });
})();
