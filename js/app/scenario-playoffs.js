/* Scenario page for the playoffs: single-elimination bracket, what-if pins and real results. */
(() => {
  "use strict";

  const App = window.App;
  const { S, $, pct, t, th, state, scoresHTML, teamChip, activeResults } = App;
  const ROUND_KEYS = ["round.qfs", "round.sfs", "round.final"];

  function renderPlayoffScenario() {
    const s = state.single, realMode = s.entry === "real";
    App.settleResults();
    const fixed = activeResults();
    let res;
    for (let guard = 0; guard < 5; guard++) {
      res = S.runBracketScenario(state.model.prob, { seed: s.seed, forced: s.forced, fixed, rounds: state.stage.rounds, mode: s.mode });
      const active = new Set(res.trace.map((m) => m.key));
      let pruned = false;
      for (const key of [...s.forced.keys()]) if (!active.has(key) || fixed.has(key)) { s.forced.delete(key); pruned = true; }
      if (!pruned) break;
    }
    s.result = res;

    const matchHTML = ({ round, key, a, b, winner, chance, bo, fixed: isFixed }) => `<div class="match pmatch ${isFixed ? "is-real" : ""}">
      <div class="pmeta">${t("common.bo", { n: bo })}</div>${[a, b].map((i) => {
        const own = i === a ? chance : 1 - chance;
        const pinned = !isFixed && s.forced.get(key) === i;
        const name = state.teams[i].name;
        const unsettled = realMode && round > s.openRound;
        const title = realMode
          ? (unsettled ? t("bracket.unsettledPo")
            : isFixed && winner === i ? th("bracket.removeReal", { team: name }) : th("bracket.markReal", { team: name }))
          : (isFixed ? th("bracket.realWon", { team: state.teams[winner].name })
            : th(pinned ? "bracket.unpin" : "bracket.pin", { team: name }));
        const cls = [pinned ? "locked" : "", isFixed ? (winner === i ? "real" : "real-lost") : "", !isFixed && winner === i && own < 0.5 ? "upset" : "", unsettled ? "unsettled" : ""].join(" ");
        return `<button data-key="${key}" data-team="${i}" data-round="${round}" class="${cls}" aria-pressed="${winner === i}" title="${title}">
          <span class="seedno num">#${i + 1}</span>${teamChip(i)}<span class="odds">${isFixed ? (winner === i ? `<span class="realmark" aria-label="${t("common.realResult")}">✓</span>` : "")
            : pct(own, 0)}${pinned ? `<span class="lock" aria-label="${t("common.pinned")}">◇</span>` : ""}</span>${scoresHTML(i)}</button>`;
      }).join("")}</div>`;

    const cols = ROUND_KEYS.map((key, r) => `<div class="pcol r${r + 1}"><h3>${t(key)}</h3><div class="pmatches">${
      res.trace.filter((m) => m.round === r + 1).map(matchHTML).join("")}</div></div>`).join("");
    const champ = res.champion;
    $("pbracket").innerHTML = cols + `<div class="pcol champ"><h3>${t("round.champion")}</h3><div class="pmatches"><div class="champion">
      ${teamChip(champ)}${scoresHTML(champ)}</div></div></div>`;
    App.renderScenarioToolbar($("pbracket"));
    App.renderWhatIf();
  }

  function bindPlayoffScenario() {
    $("pbracket").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-key]"); if (!btn) return;
      const { key, team } = btn.dataset, f = state.single.forced;
      if (state.single.entry === "real") {
        if (state.replay != null) { state.single.notice = App.notice("notice.replay"); renderPlayoffScenario(); return; }
        if (+btn.dataset.round > state.single.openRound) return;
        App.setRealResult(key, +team);
      } else {
        if (activeResults().has(key)) return;
        if (f.get(key) === +team) f.delete(key); else f.set(key, +team);
        state.single.notice = "";
        renderPlayoffScenario();
      }
    });
  }

  Object.assign(App, { renderPlayoffScenario, bindPlayoffScenario });
})();
