/* Playoff Pick’Em cards: 7-pick bracket editor, Valve’s three goals, Maximize and the cards-across-weights stats. */
(() => {
  "use strict";

  const App = window.App;
  const { S, $, esc, pct, t, th, fmtNum, SWEEP, CARD_COLORS, state, teamLogo, save, viewData, activeResults } = App;
  const ROUND_OF_SLOT = [1, 1, 1, 1, 2, 2, 3];
  const GOALS = ["all", "champ", "exp"];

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
      aria-pressed="${picked}" title="${name}${p !== null ? ` · ${t("po.chanceTo" + ROUND_OF_SLOT[slot], { chance: pct(p, 1) })}` : ""}">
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
    const need = (slot) => (slot < 4 ? "" : t(slot < 6 ? "po.needQf" : "po.needSf"));
    const row = (slot) => {
      const opts = slotOptions(slot);
      return `<div class="porow">${opts.length === 2 ? opts.map((tm) => optionTile(c, slot, tm, picks[slot] === tm, status[slot], odds)).join(`<span class="povs">${t("common.vs")}</span>`)
        : `<span class="poneed">${need(slot)}</span>`}</div>`;
    };
    const col = (title, slots) => `<div class="pocol"><h4>${title}</h4>${slots.map(row).join("")}</div>`;
    const placed = picks.filter((tm) => tm >= 0).length;
    const valid = S.isPlayoffCardValid(picks);
    const busted = valid && activeResults().size > 0 && S.isPlayoffCardBusted(status);
    let stats;
    if (!hist) stats = `<p class="muted">${t("common.waiting")}</p>`;
    else if (!valid) stats = `<p class="warn">${t("po.makeAll", { placed })}</p>`;
    else {
      const s = S.playoffCardStats(picks, hist);
      stats = (busted
        ? `<div class="bigstat busted"><b class="busted-badge" title="${t("busted.title", { chance: pct(s.all) })}">${t("busted.badge")}</b><span>${t("po.allGoals")}</span></div>`
        : `<div class="bigstat"><b class="num">${pct(s.all)}</b><span>${t("po.allGoals")}</span></div>`) + `
        <div class="bigstat sm"><b class="num">${pct(s.qf2, 0)}</b><span>${t("po.qf2")}</span></div>
        <div class="bigstat sm"><b class="num">${pct(s.sf1, 0)}</b><span>${t("po.sf1")}</span></div>
        <div class="bigstat sm"><b class="num">${pct(s.champ, 0)}</b><span>${t("po.champ")}</span></div>
        <div class="bigstat sm"><b class="num">${fmtNum(s.expected)}</b><span>${t("po.avgRight")}</span></div>`;
    }
    if (activeResults().size) {
      const right = status.filter((x) => x === "correct").length, wrong = status.filter((x) => x === "wrong").length;
      stats += `<div class="bigstat real"><b class="num">${right}<small>/7</small></b><span>${t("po.alreadyRight", { n: wrong })}</span></div>`;
    }
    const goalSelect = `<select class="pogoal" aria-label="${t("max.goalLabel")}">${GOALS.map((v) => `<option value="${v}" ${state.maxGoalPlayoff === v ? "selected" : ""}>${t("po.goal." + v)}</option>`).join("")}</select>`;
    return `<article class="pcard pocard" data-card="${c}">
      <header>
        <h3><i class="swatch-dot" style="background:${CARD_COLORS[c % CARD_COLORS.length]}"></i>${App.cardNameInput(card, c)}${placed < 7 ? ` <small class="muted num">${placed}/7</small>` : ""}</h3>
        <div class="cstats">${stats}</div>
        <div class="toolbar">${valid ? "" : `<div class="maxctl" role="group" aria-label="${th("max.groupLabel", { card: card.name })}">
            <button class="btn small" data-act="max" title="${t("po.maxTitle")}">${t("max.button")}</button>${goalSelect}
            <span class="tip" tabindex="0"><span class="tipicon" aria-hidden="true">?</span><span class="tipbox" role="tooltip">${t("po.maxTip")}</span></span>
          </div>`}
          ${App.cardButtonsHTML(card, total)}</div>
      </header>
      <div class="pobracket">${col(t("round.qfs"), [0, 1, 2, 3])}${col(t("round.sfs"), [4, 5])}${col(t("round.champion"), [6])}</div>
    </article>`;
  }

  function renderPlayoffCards() {
    if (!state.cards.length || !state.cards.every((c) => c.picks)) state.cards = [emptyCard(App.defaultCardName("A"))];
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
