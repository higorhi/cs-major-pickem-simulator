/* Scenario page for the playoffs: independently advancing feeders and a real-results view. */
(() => {
  "use strict";

  const App = window.App;
  const { $, esc, t, state, scenarioScores, teamChip, teamLogo, scenarioRoundName } = App;
  const feederId = (round, slot) => `${round}:${slot}`;
  const matchName = (round, slot) => round === 3 ? scenarioRoundName(round)
    : `${scenarioRoundName(round)} ${App.fmtInt(slot + 1)}`;

  function renderPlayoffScenario(animate = false) {
    const bracket = $("pbracket"), restoreFocus = App.preserveBracketFocus(bracket);
    const reveal = App.prepareBracketMotion(bracket, animate);
    const { res, manualKeys } = App.bracketView();
    const bySlot = new Map(res.trace.map((m) => [feederId(m.round, m.slot), m]));
    const list = new Intl.ListFormat(App.I18N.getLocale(), { type: "disjunction" });

    function possibleWinners(round, slot) {
      const m = bySlot.get(feederId(round, slot));
      if (!m) return [];
      if (m.winner !== null) return [m.winner];
      return [m.a, m.b].flatMap((team, side) => team !== null ? [team] : possibleWinners(round - 1, slot * 2 + side));
    }

    function feederPlaceholder(round, slot) {
      const match = matchName(round, slot), wait = t("bracket.waitFeeder", { match });
      const candidates = possibleWinners(round, slot);
      const showOptions = candidates.length >= 2 && candidates.length <= 4;
      const names = showOptions ? list.format(candidates.map((i) => state.teams[i].name)) : "";
      return `<button type="button" class="bracket-placeholder bracket-empty-team" data-feeder-jump="${feederId(round, slot)}"
        aria-label="${esc([t("bracket.tbd"), wait, names].filter(Boolean).join(" · "))}"
        title="${esc(t("bracket.goRound", { round: match }))}"><span class="bracket-feeder-wait">${esc(wait)}</span>${showOptions ?
          `<span class="bracket-feeder-options" aria-hidden="true">${candidates.map((i) => `<span class="bracket-feeder-option">${teamLogo(i)}</span>`).join("")}</span>` : ""}</button>`;
    }
    const matchHTML = (m) => {
      const { round, slot, key, a, b, bo, fixed } = m;
      const speculative = key != null && !manualKeys.has(key);
      return `<div class="match pmatch ${key == null ? "bracket-empty-match" : ""} ${fixed ? "is-real" : ""} ${speculative ? "projected-fixture" : ""}">
        <div class="pmeta" tabindex="-1" data-feeder-focus="${feederId(round, slot)}">${esc(matchName(round, slot))} · ${t("common.bo", { n: bo })}</div>
        ${[a, b].map((i, side) => {
          if (i === null) return feederPlaceholder(round - 1, slot * 2 + side);
          const seed = `<span class="seedno num">#${i + 1}</span>`;
          const participant = `side:${round}:${slot}:${side}:${i}`;
          if (key == null) return `<div class="bracket-placeholder bracket-known-team" data-bracket-reveal="${participant}">${seed}${teamChip(i)}${scenarioScores(i)}</div>`;
          return App.scenarioSide(m, i, seed, participant);
        }).join("")}</div>`;
    };

    const cols = [1, 2, 3].map((round) => `<div class="pcol r${round}" data-round-column="${round}">
      <h3 tabindex="-1" data-round-focus="${round}">${scenarioRoundName(round)}</h3><div class="pmatches">${
      res.trace.filter((m) => m.round === round).map(matchHTML).join("")}</div></div>`).join("");
    const champ = res.champion;
    bracket.innerHTML = cols + `<div class="pcol champ" data-round-column="4"><h3 tabindex="-1" data-round-focus="4">${t("round.champion")}</h3><div class="pmatches"><div class="champion" ${champ === null ? "" : `data-bracket-reveal="champion:${champ}"`}>
      ${champ === null ? feederPlaceholder(3, 0) : `${teamChip(champ)}${scenarioScores(champ)}`}</div></div></div>`;
    const blocker = res.trace.find((m) => m.key != null && m.winner === null);
    App.renderBracketPresentation(bracket, blocker?.round ?? 3, [1, 2, 3].map(scenarioRoundName).concat(t("round.champion")));
    App.renderScenarioToolbar(bracket, blocker?.round, blocker && { id: feederId(blocker.round, blocker.slot), label: matchName(blocker.round, blocker.slot) });
    App.renderWhatIf();
    restoreFocus();
    reveal();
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
