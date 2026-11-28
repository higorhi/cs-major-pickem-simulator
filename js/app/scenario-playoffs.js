/* Scenario page for the playoffs: independently advancing feeders and a real-results view. */
(() => {
  "use strict";

  const App = window.App;
  const { $, esc, t, state, scoresHTML, teamChip, scenarioRoundName } = App;
  const feederId = (round, slot) => `${round}:${slot}`;
  const matchName = (round, slot) => round === 3 ? scenarioRoundName(round)
    : `${scenarioRoundName(round)} ${App.fmtInt(slot + 1)}`;

  function feederPlaceholder(round, slot) {
    const match = matchName(round, slot);
    return `<button type="button" class="bracket-placeholder" data-feeder-jump="${feederId(round, slot)}"
      aria-label="${esc(`${t("bracket.tbd")} · ${t("bracket.waitFeeder", { match })}`)}"
      title="${esc(t("bracket.goRound", { round: match }))}">${esc(t("bracket.waitFeeder", { match }))}</button>`;
  }

  function renderPlayoffScenario() {
    const bracket = $("pbracket"), restoreFocus = App.preserveBracketFocus(bracket);
    const { res, manualKeys } = App.bracketView();
    const matchHTML = (m) => {
      const { round, slot, key, a, b, bo, fixed } = m;
      const speculative = key != null && !manualKeys.has(key);
      return `<div class="match pmatch ${fixed ? "is-real" : ""} ${speculative ? "projected-fixture" : ""}">
        <div class="pmeta" tabindex="-1" data-feeder-focus="${feederId(round, slot)}">${esc(matchName(round, slot))} · ${t("common.bo", { n: bo })}</div>
        ${[a, b].map((i, side) => {
          if (i === null) return feederPlaceholder(round - 1, slot * 2 + side);
          const seed = `<span class="seedno num">#${i + 1}</span>`;
          if (key == null) return `<div class="bracket-placeholder">${seed}${teamChip(i)}${scoresHTML(i)}</div>`;
          return App.scenarioSide(m, i, seed);
        }).join("")}</div>`;
    };

    const cols = [1, 2, 3].map((round) => `<div class="pcol r${round}" data-round-column="${round}">
      <h3 tabindex="-1" data-round-focus="${round}">${scenarioRoundName(round)}</h3><div class="pmatches">${
      res.trace.filter((m) => m.round === round).map(matchHTML).join("")}</div></div>`).join("");
    const champ = res.champion;
    bracket.innerHTML = cols + `<div class="pcol champ" data-round-column="4"><h3 tabindex="-1" data-round-focus="4">${t("round.champion")}</h3><div class="pmatches"><div class="champion">
      ${champ === null ? feederPlaceholder(3, 0) : `${teamChip(champ)}${scoresHTML(champ)}`}</div></div></div>`;
    const blocker = res.trace.find((m) => m.key != null && m.winner === null);
    App.renderScenarioToolbar(bracket, blocker?.round, blocker && { id: feederId(blocker.round, blocker.slot), label: matchName(blocker.round, blocker.slot) });
    App.renderWhatIf();
    restoreFocus();
  }

  function bindPlayoffScenario() {
    $("pbracket").addEventListener("click", (e) => {
      const feeder = e.target.closest("button[data-feeder-jump]");
      if (feeder) { App.jumpToBlocker(feeder.dataset.feederJump); return; }
      App.editBracketMatch(e.target.closest("button[data-key]"));
    });
  }

  Object.assign(App, { renderPlayoffScenario, bindPlayoffScenario });
})();
