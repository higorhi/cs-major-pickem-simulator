/* Playoff Pick’Em cards: 7-pick bracket editor, Valve’s three goals, Maximize and the cards-across-weights stats. */
(() => {
  "use strict";

  const App = window.App;
  const { S, $, esc, pct, SWEEP, CARD_COLORS, state, teamLogo, save, viewData, activeResults } = App;
  const ROUND_OF_SLOT = [1, 1, 1, 1, 2, 2, 3];
  const GOALS = [["all", "all three goals"], ["champ", "the champion pick"], ["exp", "number of right picks"]];

  const emptyCard = (name) => ({ name, picks: S.EMPTY_CARD() });

  /** Outcome histogram of a simulation run (memoised per run). */
  const histOf = (data, view, run) => App.memo(data, `hist:${view}`, () => S.outcomeHistogram(run.codes, run.count));
  function currentHist() {
    const d = state.many.data;
    if (!d || d.type !== "playoffs") return null;
    return histOf(d, state.many.view, viewData());
  }

  /** Chance of reaching each round per team in the current odds view: [won QF, won SF, champion]. */
  function roundOdds() {
    const d = viewData();
    if (!d || state.many.data.type !== "playoffs") return null;
    return d.counts.map((c) => [(c[1] + c[2] + c[3]) / d.count, (c[2] + c[3]) / d.count, c[3] / d.count]);
  }

  function optionTile(c, slot, team, picked, status, odds) {
    const name = esc(state.teams[team].name);
    const p = odds ? odds[team][ROUND_OF_SLOT[slot] - 1] : null;
    const mark = picked && status !== "open" ? `<span class="pickmark ${status}">${status === "correct" ? "✓" : "✗"}</span>` : "";
    return `<button class="potile ${picked ? "picked" : ""} ${picked && status !== "open" ? "pick-" + status : ""}" data-card="${c}" data-slot="${slot}" data-team="${team}"
      aria-pressed="${picked}" title="${name}${p !== null ? ` · ${pct(p, 1)} to ${["win the quarterfinal", "win the semifinal", "win the title"][ROUND_OF_SLOT[slot] - 1]}` : ""}">
      <span class="tlogo">${teamLogo(team)}</span><span class="tprob num">${p !== null ? pct(p, 0) : "&nbsp;"}</span>${mark}</button>`;
  }

  function cardHTML(card, c, total, odds, hist) {
    const picks = card.picks;
    const status = S.playoffPickStatus(picks, activeResults());
    const slotOptions = (slot) => {
      if (slot < 4) return S.QUARTERFINALS[slot];
      if (slot === 4) return [picks[0], picks[1]].filter((t) => t >= 0);
      if (slot === 5) return [picks[2], picks[3]].filter((t) => t >= 0);
      return [picks[4], picks[5]].filter((t) => t >= 0);
    };
    const need = ["", "", "", "", "Pick both quarterfinals on this side first", "Pick both quarterfinals on this side first", "Pick both semifinals first"];
    const row = (slot) => {
      const opts = slotOptions(slot);
      return `<div class="porow">${opts.length === 2 ? opts.map((t) => optionTile(c, slot, t, picks[slot] === t, status[slot], odds)).join('<span class="povs">vs</span>')
        : `<span class="poneed">${need[slot]}</span>`}</div>`;
    };
    const col = (title, slots) => `<div class="pocol"><h4>${title}</h4>${slots.map(row).join("")}</div>`;
    const placed = picks.filter((t) => t >= 0).length;
    const valid = S.isPlayoffCardValid(picks);
    let stats;
    if (!hist) stats = `<p class="muted">Waiting for the simulation…</p>`;
    else if (!valid) stats = `<p class="warn">Make all 7 picks to see the odds (${placed}/7).</p>`;
    else {
      const s = S.playoffCardStats(picks, hist);
      stats = `<div class="bigstat"><b class="num">${pct(s.all)}</b><span>all three goals</span></div>
        <div class="bigstat sm"><b class="num">${pct(s.qf2, 0)}</b><span>2+ quarterfinals</span></div>
        <div class="bigstat sm"><b class="num">${pct(s.sf1, 0)}</b><span>1+ semifinal</span></div>
        <div class="bigstat sm"><b class="num">${pct(s.champ, 0)}</b><span>champion</span></div>
        <div class="bigstat sm"><b class="num">${s.expected.toFixed(2)}</b><span>avg right of 7</span></div>`;
    }
    if (activeResults().size) {
      const right = status.filter((x) => x === "correct").length, wrong = status.filter((x) => x === "wrong").length;
      stats += `<div class="bigstat real"><b class="num">${right}<small>/7</small></b><span>already right · ${wrong} wrong</span></div>`;
    }
    const goalSelect = `<select class="pogoal" aria-label="What to maximize">${GOALS.map(([v, l]) => `<option value="${v}" ${state.maxGoalPlayoff === v ? "selected" : ""}>${l}</option>`).join("")}</select>`;
    return `<article class="pcard pocard" data-card="${c}">
      <header>
        <h3><i class="swatch-dot" style="background:${CARD_COLORS[c % CARD_COLORS.length]}"></i>${App.cardNameInput(card, c)}${placed < 7 ? ` <small class="muted num">${placed}/7</small>` : ""}</h3>
        <div class="cstats">${stats}</div>
        <div class="toolbar">${valid ? "" : `<div class="maxctl" role="group" aria-label="Fill ${esc(card.name)} automatically">
            <button class="btn small" data-act="max" title="Replace this card with the best bracket for the goal on the right">Maximize</button>${goalSelect}
            <span class="tip" tabindex="0"><span class="tipicon" aria-hidden="true">?</span><span class="tipbox" role="tooltip">
              <b>All three goals</b> finds the bracket most likely to complete Valve’s three playoff challenges at once: 2+ correct quarterfinals, 1+ correct semifinal and the champion.
              <b>The champion pick</b> picks the most likely champion first, then the best bracket around it.
              <b>Number of right picks</b> maximizes the average number of correct picks out of 7.
              <span class="muted">All 128 possible brackets are checked on start-of-stage simulations (no playoff results, like in the game), using the “Odds from” setting.</span></span></span>
          </div>`}
          <button class="iconbtn" data-act="clear" title="Clear all picks on ${esc(card.name)}" aria-label="Clear ${esc(card.name)}">${App.ICON_ERASER}</button>
          ${total > 1 ? `<button class="iconbtn danger" data-act="delete" title="Delete ${esc(card.name)}" aria-label="Delete ${esc(card.name)}">${App.ICON_TRASH}</button>` : ""}</div>
      </header>
      <div class="pobracket">${col("Quarterfinals", [0, 1, 2, 3])}${col("Semifinals", [4, 5])}${col("Champion", [6])}</div>
    </article>`;
  }

  function renderPlayoffCards() {
    if (!state.cards.length || !state.cards.every((c) => c.picks)) state.cards = [emptyCard("Card A")];
    const odds = roundOdds(), hist = currentHist(), total = state.cards.length;
    $("addCard").disabled = total >= App.MAX_CARDS;
    $("cards").innerHTML = state.cards.map((card, c) => cardHTML(card, c, total, odds, hist)).join("");
    App.renderSweep();
  }

  /** Per-card values at each VRS weight and the pooled average, with a paired leader (exact over the 128 outcomes). */
  function playoffSweepStats() {
    const d = state.many.data, byP = state.sweepMetric === "p";
    const cards = state.cards.map((card, i) => ({ card, i })).filter(({ card }) => card.picks && S.isPlayoffCardValid(card.picks));
    const cols = [...d.runs.map((run, k) => ({ view: k, run })), { view: "avg", run: d.pooled }];
    const metric = (picks, o) => {
      const h = S.playoffHits(picks, o);
      return byP ? (h.qf >= 2 && h.sf >= 1 && h.champ ? 1 : 0) : h.qf + h.sf + h.champ;
    };
    return {
      cards,
      cols: cols.map(({ view, run }) => {
        const hist = histOf(d, view, run);
        const per = cards.map(({ card }) => Array.from({ length: 128 }, (_, o) => metric(card.picks, o)));
        const values = per.map((m) => m.reduce((sum, v, o) => sum + v * hist[o], 0) / run.count);
        const order = values.map((_, k) => k).sort((a, b) => values[b] - values[a]);
        let leader = null;
        if (cards.length > 1) {
          const a = per[order[0]], b = per[order[1]];
          let mean = 0, sq = 0;
          for (let o = 0; o < 128; o++) { const diff = a[o] - b[o]; mean += hist[o] * diff; sq += hist[o] * diff * diff; }
          mean /= run.count; sq /= run.count;
          const se = Math.sqrt(Math.max(0, sq - mean * mean) / run.count);
          leader = { k: order[0], margin: mean, tied: mean < 2 * se };
        }
        return { view, values, leader };
      }),
    };
  }

  function playoffCardAction(btn) {
    const c = +btn.closest(".pcard").dataset.card, card = state.cards[c];
    const act = btn.dataset.act;
    if (act === "clear") card.picks = S.EMPTY_CARD();
    else if (act === "delete") state.cards.splice(c, 1);
    else if (act === "max") {
      // Maximize only knows what a player knew when picks locked: start-of-stage simulations.
      App.lockData().then((d) => {
        if (!d) return;
        const run = state.many.view === "avg" ? d.pooled : d.runs[state.many.view];
        const hist = histOf(d, state.many.view, run);
        card.picks = S.bestPlayoffCard(hist, state.maxGoalPlayoff);
        save(); renderPlayoffCards();
      });
      return;
    }
    save(); renderPlayoffCards();
  }

  function bindPlayoffCards() {
    try { state.maxGoalPlayoff = localStorage.getItem("major-sim:maxGoalPlayoff") || "all"; } catch { state.maxGoalPlayoff = "all"; }
    $("cards").addEventListener("click", (e) => {
      const tile = e.target.closest(".potile"); if (!tile || $("pickemPanel").classList.contains("mode-tracking")) return;
      const card = state.cards[+tile.dataset.card], slot = +tile.dataset.slot, team = +tile.dataset.team;
      card.picks = S.setPlayoffPick(card.picks, slot, card.picks[slot] === team ? -1 : team);
      save(); renderPlayoffCards();
    });
    $("cards").addEventListener("change", (e) => {
      if (!e.target.matches("select.pogoal")) return;
      state.maxGoalPlayoff = e.target.value;
      try { localStorage.setItem("major-sim:maxGoalPlayoff", state.maxGoalPlayoff); } catch { /* ignore */ }
      document.querySelectorAll("select.pogoal").forEach((sel) => { sel.value = state.maxGoalPlayoff; });
    });
  }

  Object.assign(App, { emptyPlayoffCard: emptyCard, renderPlayoffCards, playoffSweepStats, playoffCardAction, bindPlayoffCards });
})();
