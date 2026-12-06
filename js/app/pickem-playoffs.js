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
    if (!App.modelReady() || !d || d.type !== "playoffs") return null;
    return histOf(d, state.many.view, viewData());
  }

  /** Chance of reaching each round per team in the current odds view: [won QF, won SF, champion]. */
  function roundOdds(d) {
    if (!d) return null;
    return d.counts.map((c) => [(c[1] + c[2] + c[3]) / d.count, (c[2] + c[3]) / d.count, c[3] / d.count]);
  }

  const chanceLabel = (slot, chance) => t("po.chanceTo" + ROUND_OF_SLOT[slot], { chance: pct(chance, 1) });

  function optionTile(c, slot, team, picked, status, odds, tracking) {
    const name = esc(state.teams[team].name);
    const p = odds ? odds[team][ROUND_OF_SLOT[slot] - 1] : null;
    const mark = tracking ? App.trackingTicket.decisionHTML : picked && status !== "open" ? `<span class="pickmark ${status}">${status === "correct" ? "✓" : "✗"}</span>` : "";
    const label = `${name}${p !== null ? ` · ${esc(chanceLabel(slot, p))}` : ""}`;
    return `<button type="button" class="potile ${picked ? "picked" : ""} ${picked && status !== "open" ? "pick-" + status : ""}" data-card="${c}" data-slot="${slot}" data-team="${team}"
      style="--v:${(p ?? 0).toFixed(2)}" aria-pressed="${picked}" ${tracking ? 'aria-disabled="true"' : ""} aria-label="${label}" title="${label}">
      <span class="tlogo" aria-hidden="true">${teamLogo(team)}</span><span class="poteam-name">${name}</span>${p !== null ? `<span class="tprob num">${pct(p, 0)}</span>` : '<span class="tprob num"></span>'}${mark}</button>`;
  }

  const pickGroups = [["round.qfs", [0, 1, 2, 3]], ["round.sfs", [4, 5]], ["round.champion", [6]]];

  function summaryHTML(picks, c, odds, status, tracking) {
    return `<div class="po-summary">${pickGroups.map(([key, slots]) => `<div class="po-summary-round">
      <h4>${t(key)}</h4><div class="po-summary-tiles">${slots.map((slot) => picks[slot] >= 0
        ? optionTile(c, slot, picks[slot], true, status[slot] ?? "open", odds, tracking)
        : `<span class="po-empty-pick" aria-label="${th("po.emptyPick")}">—</span>`).join("")}</div></div>`).join("")}</div>`;
  }

  function cardHTML(card, c, total, odds, hist, tracking = false, compact = false, summary = tracking) {
    const picks = card.picks;
    const status = tracking ? [] : S.playoffPickStatus(picks, activeResults());
    const slotOptions = (slot) => {
      if (slot < 4) return S.QUARTERFINALS[slot];
      if (slot === 4) return [picks[0], picks[1]].filter((t) => t >= 0);
      if (slot === 5) return [picks[2], picks[3]].filter((t) => t >= 0);
      return [picks[4], picks[5]].filter((t) => t >= 0);
    };
    const need = (slot) => (slot < 4 ? "" : t(slot < 6 ? "po.needQf" : "po.needSf"));
    const row = (slot) => {
      const opts = slotOptions(slot);
      return `<div class="poslot"><div class="porow${picks[slot] >= 0 ? " has-pick" : ""}">${opts.length === 2 ? opts.map((tm) => optionTile(c, slot, tm, picks[slot] === tm, status[slot] ?? "open", odds, tracking)).join("")
        : `<span class="poneed">${need(slot)}</span>`}</div></div>`;
    };
    const col = (title, slots) => `<div class="pocol"><h4>${title}</h4>${slots.map(row).join("")}</div>`;
    const placed = picks.filter((tm) => tm >= 0).length;
    const valid = S.isPlayoffCardValid(picks);
    const stats = tracking ? App.trackingTicket.statsHTML(c) : builderStatsHTML(picks, status, hist, valid, placed);
    const goalSelect = `<select class="goal pogoal" aria-label="${t("max.goalLabel")}">${GOALS.map((v) => `<option value="${v}" ${state.maxGoalPlayoff === v ? "selected" : ""}>${t("po.goal." + v)}</option>`).join("")}</select>`;
    return `<article class="pcard pocard${compact ? " compact-playoff" : ""}" data-card="${c}">
      <header>
        <h3><i class="swatch-dot" style="background:${CARD_COLORS[c % CARD_COLORS.length]}"></i>${App.cardNameInput(card, c)}${placed < 7 ? ` <small class="muted num">${placed}/7</small>` : ""}${App.heldPicksHTML(card)}</h3>
        <div class="cstats">${stats}</div>
        <div class="toolbar">${!App.modelReady() || valid ? "" : `<div class="maxctl" role="group" aria-label="${th("max.groupLabel", { card: card.name })}">
            <button class="btn small" data-act="max" title="${t("po.maxTitle")}">${t("max.button")}</button>${goalSelect}
            <span class="tip" tabindex="0"><span class="tipicon" aria-hidden="true">?</span><span class="tipbox" role="tooltip">${t("po.maxTip")}</span></span>
          </div>`}
          ${App.cardButtonsHTML(card, total)}</div>
      </header>
      ${summary ? summaryHTML(picks, c, odds, status, tracking)
        : `<div class="pobracket">${pickGroups.map(([key, slots]) => col(t(key === "round.champion" ? "round.final" : key), slots)).join("")}</div>`}
    </article>`;
  }

  const incompleteHTML = (placed) => `<p class="warn">${t(App.modelReady() ? "po.makeAll" : "po.makeAllManual", { placed })}</p>`;
  function playoffProgressHTML(status) {
    const right = status.filter((x) => x === "correct").length, wrong = status.filter((x) => x === "wrong").length;
    return `<div class="bigstat real"><b class="num">${right}<small>/7</small></b><span>${t("po.alreadyRight", { n: wrong })}</span></div>`;
  }
  function playoffForecastHTML(stats) {
    const stat = (label, value) => `<div class="bigstat sm"><b class="num">${value}</b><span>${label}</span></div>`;
    const probability = (key) => stats ? pct(stats[key], 0) : "—";
    return stat(t("po.qf2"), probability("qf2")) + stat(t("po.sf1"), probability("sf1")) + stat(t("po.champ"), probability("champ")) +
      stat(t("po.avgRight"), stats ? fmtNum(stats.expected) : "—");
  }
  function builderStatsHTML(picks, status, hist, valid, placed) {
    const fixed = activeResults().size > 0;
    let stats;
    if (!App.modelReady()) stats = valid ? "" : incompleteHTML(placed);
    else if (!hist) stats = `<p class="muted">${t("common.waiting")}</p>`;
    else if (!valid) stats = incompleteHTML(placed);
    else {
      const s = S.playoffCardStats(picks, hist), busted = fixed && S.isPlayoffCardBusted(status);
      stats = (busted
        ? `<div class="bigstat busted"><b class="busted-badge" title="${t("busted.title", { chance: pct(s.all) })}">${t("busted.badge")}</b><span>${t("po.allGoals")}</span></div>`
        : `<div class="bigstat"><b class="num">${pct(s.all)}</b><span>${t("po.allGoals")}</span></div>`) + playoffForecastHTML(s);
    }
    return stats + (fixed ? playoffProgressHTML(status) : "");
  }

  function playoffForecast(card, sweep) {
    const run = App.trackingTicket.runForView(sweep);
    return run ? S.playoffCardStats(card.picks, histOf(sweep, state.many.view, run)) : null;
  }

  function updatePlayoffCard(el, card, context, odds) {
    const ticket = App.trackingTicket, decisions = S.pickDecisions(card, context.destination);
    el.querySelectorAll(".potile").forEach((tile) => {
      const { slot, team } = tile.dataset;
      const decision = +team === card.picks[slot] ? decisions[slot] : null;
      ticket.updateTile(tile, decision, context, odds?.[team][ROUND_OF_SLOT[slot] - 1], (p) => chanceLabel(slot, p));
    });
    const valid = S.isPlayoffCardValid(card.picks), status = decisions.map((decision) => decision.status);
    const rated = App.modelReady();
    const forecast = rated && valid ? playoffForecast(card, context.destinationRun) : null;
    const baseline = rated && valid && !context.live ? playoffForecast(card, context.baselineRun) : null;
    ticket.updateStats(el, context, {
      metric: rated && valid ? (at) => `${t("po.allGoals")} · ${at}` : null,
      destination: forecast?.all, baseline: baseline?.all,
      busted: rated && valid && context.destination.size > 0 && S.isPlayoffCardBusted(status),
      clinched: rated && valid && S.isPlayoffCardClinched(status),
      extra: !valid ? incompleteHTML(card.picks.filter((team) => team >= 0).length) : rated ? playoffForecastHTML(forecast) : "",
      progress: context.destination.size ? playoffProgressHTML(status) : "",
    });
  }

  function playoffImageCards() {
    const odds = roundOdds(App.modelReady() && state.many.data?.type === "playoffs" ? viewData() : null);
    const hist = currentHist();
    return state.cards.map((card, c) => cardHTML(card, c, state.cards.length, odds, hist, false, false, true)).join("");
  }

  function renderPlayoffCards(tracking = null) {
    if (!state.cards.length || !state.cards.every((c) => c.picks)) state.cards = [emptyCard(App.defaultCardName("A"))];
    const total = state.cards.length;
    $("addCard").disabled = total >= App.MAX_CARDS;
    if (tracking) {
      const ticket = App.trackingTicket, odds = roundOdds(ticket.runForView(tracking.destinationRun));
      ticket.updateCards(tracking, () => state.cards.map((card, c) => cardHTML(card, c, total, null, null, true)).join(""),
        (el, card) => updatePlayoffCard(el, card, tracking, odds));
    } else {
      const odds = roundOdds(App.modelReady() && state.many.data?.type === "playoffs" ? viewData() : null), hist = currentHist();
      const compact = App.compactPickBuilder(), active = App.activeCard(), root = $("cards");
      const focusedTile = (compact || root.querySelector(".compact-playoff")) && root.querySelector(".potile:focus");
      root.innerHTML = state.cards.map((card, c) => !compact || c === active ? cardHTML(card, c, total, odds, hist, false, compact) : "").join("");
      if (focusedTile) {
        const { card, slot, team } = focusedTile.dataset;
        root.querySelector(`.potile[data-card="${card}"][data-slot="${slot}"][data-team="${team}"]`)?.focus({ preventScroll: true });
      }
    }
    App.renderSweep(tracking);
  }

  /** Per-card values at each VRS weight and the pooled average, with a paired leader (exact over the 128 outcomes). */
  function playoffSweepStats(d = state.many.data) {
    const byP = state.sweepMetric === "p";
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
    if (act === "clear") {
      App.clearHeldCardPicks?.(card);
      card.picks = S.EMPTY_CARD();
    }
    else if (act === "delete") state.cards.splice(c, 1);
    else if (act === "max") {
      if (!App.modelReady()) return;
      const stage = state.stage;
      // Maximize only knows what a player knew when picks locked: start-of-stage simulations.
      App.lockData().then((d) => {
        if (!d || !App.modelReady() || state.stage !== stage || !state.cards.includes(card)) return;
        const run = state.many.view === "avg" ? d.pooled : d.runs[state.many.view];
        const hist = histOf(d, state.many.view, run);
        card.picks = S.bestPlayoffCard(hist, state.maxGoalPlayoff);
        save(); App.renderPickem();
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

  Object.assign(App, { playoffForecast, emptyPlayoffCard: emptyCard, playoffImageCards, renderPlayoffCards, playoffSweepStats, playoffCardAction, bindPlayoffCards });
})();
