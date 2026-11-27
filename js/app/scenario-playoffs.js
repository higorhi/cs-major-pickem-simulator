/* Scenario page for the playoffs: single-elimination bracket, what-if pins and real results. */
(() => {
  "use strict";

  const App = window.App;
  const { S, $, esc, pct, state, scoresHTML, teamChip, activeResults } = App;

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
      <div class="pmeta">BO${bo}</div>${[a, b].map((i) => {
        const own = i === a ? chance : 1 - chance;
        const pinned = !isFixed && s.forced.get(key) === i;
        const name = esc(state.teams[i].name);
        const unsettled = realMode && round > s.openRound;
        const title = realMode
          ? (unsettled ? "This match depends on earlier results; enter those first"
            : isFixed && winner === i ? `Remove the real result (${name} won)` : `Mark ${name} as the real winner`)
          : (isFixed ? `Real result: ${esc(state.teams[winner].name)} won. Switch to “Enter real results” to change it`
            : `Click to ${pinned ? "unpin" : "pin"} a what-if win for ${name}`);
        const cls = [pinned ? "locked" : "", isFixed ? (winner === i ? "real" : "real-lost") : "", !isFixed && winner === i && own < 0.5 ? "upset" : "", unsettled ? "unsettled" : ""].join(" ");
        return `<button data-key="${key}" data-team="${i}" data-round="${round}" class="${cls}" aria-pressed="${winner === i}" title="${title}">
          <span class="seedno num">#${i + 1}</span>${teamChip(i)}<span class="odds">${isFixed ? (winner === i ? '<span class="realmark" aria-label="Real result">✓</span>' : "")
            : pct(own, 0)}${pinned ? '<span class="lock" aria-label="Pinned result">◇</span>' : ""}</span>${scoresHTML(i)}</button>`;
      }).join("")}</div>`;

    const cols = S.ROUND_NAMES.map((name, r) => `<div class="pcol r${r + 1}"><h3>${name}</h3><div class="pmatches">${
      res.trace.filter((m) => m.round === r + 1).map(matchHTML).join("")}</div></div>`).join("");
    const champ = res.champion;
    $("pbracket").innerHTML = cols + `<div class="pcol champ"><h3>Champion</h3><div class="pmatches"><div class="champion">
      ${teamChip(champ)}${scoresHTML(champ)}</div></div></div>`;
    App.renderScenarioToolbar($("pbracket"));
    App.renderWhatIf();
  }

  function bindPlayoffScenario() {
    $("pbracket").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-key]"); if (!btn) return;
      const { key, team } = btn.dataset, f = state.single.forced;
      if (state.single.entry === "real") {
        if (state.replay != null) { state.single.notice = "Return the replay to “Latest” to change real results."; renderPlayoffScenario(); return; }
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
