/* Results drawer: record real results round by round, opened from the stage timeline. */
(() => {
  "use strict";

  const App = window.App;
  const { S, $, esc, t, th, state, teamLogo } = App;

  const isOpen = () => $("resultsDrawer").classList.contains("open");
  const roundTitle = (r) => (state.stage.type === "playoffs" ? t(["round.qfs", "round.sfs", "round.final"][r - 1]) : t("round.n", { n: r }));

  /** Matches of every round whose pairing is known, from a deterministic play-through with all real results fixed. */
  function knownMatches() {
    const flat = state.teams.map(() => state.teams.map(() => 0.5));
    const trace = [];
    if (state.stage.type === "playoffs") S.playBracket(flat, () => 0.5, { fixed: state.results, trace, rounds: state.stage.rounds });
    else S.playSwiss(flat, () => 0.5, { fixed: state.results, trace, series: state.stage.series });
    const open = App.completeRounds() + 1;
    return { open, rounds: [...new Set(trace.map((m) => m.round))].filter((r) => r <= open).map((r) => ({ r, matches: trace.filter((m) => m.round === r) })) };
  }

  function matchRow(m) {
    const official = state.shippedResults.has(m.key);
    const winner = state.results.has(m.key) ? state.results.get(m.key) : -1;
    const side = (i) => `<button class="rs-team ${winner === i ? "win" : winner >= 0 ? "lose" : ""}" data-key="${m.key}" data-team="${i}" ${official ? "disabled" : ""}
      title="${official ? t("drawer.officialTitle") : winner === i ? t("drawer.removeTitle") : th("drawer.recordTitle", { team: state.teams[i].name })}">
      <span class="tlogo">${teamLogo(i)}</span><span class="rs-name">${esc(state.teams[i].name)}</span></button>`;
    const bo = t("common.bo", { n: m.bo });
    const meta = state.stage.type === "playoffs" ? bo : `${m.record} · ${bo}`;
    return `<div class="rs-row ${official ? "official" : ""}">${side(m.a)}<span class="rs-meta">${official ? t("drawer.official") : meta}</span>${side(m.b)}</div>`;
  }

  function renderResultsDrawer() {
    if (!state.stage || !state.teams.length) return;
    const { open, rounds } = knownMatches();
    const last = state.stage.type === "playoffs" ? 3 : 5;
    const finished = open > last;
    $("drawerTitle").textContent = finished ? t("drawer.stageResults", { stage: state.stage.label }) : App.roundT("drawer.title", open);
    const current = rounds.find((x) => x.r === open);
    const left = current ? current.matches.filter((m) => !state.results.has(m.key)).length : 0;
    $("drawerNote").innerHTML = [
      finished ? t("drawer.allDone") : t("drawer.howTo", { left: left ? t("drawer.left", { n: left }) : "" }).replace(/\s+/g, " "),
      state.single.notice ? `<b>${esc(App.noticeText(state.single.notice))}</b>` : "",
    ].filter(Boolean).join(" ");
    const earlier = rounds.filter((x) => x.r < open).reverse();
    $("drawerBody").innerHTML =
      (current ? `<div class="rs-round current">${current.matches.map(matchRow).join("")}</div>` : "") +
      earlier.map((x) => `<details class="rs-past"><summary>${roundTitle(x.r)} <span class="muted">${x.matches.length}/${x.matches.length}</span></summary>
        <div class="collapse-body rs-round">${x.matches.map(matchRow).join("")}</div></details>`).join("");
  }

  function openResults() {
    if (state.replay != null) App.setViewingPoint(App.completeRounds()); // results are entered at "now"
    state.single.notice = "";
    renderResultsDrawer();
    $("resultsDrawer").classList.add("open");
    $("resultsDrawer").setAttribute("aria-hidden", "false");
    $("scrim").hidden = false;
    requestAnimationFrame(() => $("scrim").classList.add("show"));
    setTimeout(() => $("drawerBody").querySelector("button:not([disabled])")?.focus({ preventScroll: true }), 60);
  }

  function closeResults() {
    $("resultsDrawer").classList.remove("open");
    $("resultsDrawer").setAttribute("aria-hidden", "true");
    $("scrim").classList.remove("show");
    setTimeout(() => { if (!isOpen()) $("scrim").hidden = true; }, 300);
  }

  function bindResults() {
    $("drawerClose").addEventListener("click", closeResults);
    $("scrim").addEventListener("click", closeResults);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen()) closeResults(); });
    $("drawerBody").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-key]"); if (!btn || btn.disabled) return;
      const key = btn.dataset.key, team = +btn.dataset.team;
      App.setRealResult(key, team);
      renderResultsDrawer();
      $("drawerBody").querySelector(`button[data-key="${key}"][data-team="${team}"]`)?.focus({ preventScroll: true });
    });
  }

  Object.assign(App, { openResults, closeResults, renderResultsDrawer, bindResults, resultsDrawerOpen: isOpen });
})();
