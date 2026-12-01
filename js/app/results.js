/* Results drawer: record real results round by round, opened from the stage timeline. */
(() => {
  "use strict";

  const App = window.App;
  const { S, $, esc, t, th, state, teamLogo } = App;

  let opener;
  const isOpen = () => $("resultsDrawer").classList.contains("open");
  const roundTitle = (r) => (state.stage.type === "playoffs" ? t(["round.qfs", "round.sfs", "round.final"][r - 1]) : t("round.n", { n: r }));

  /** Matches of every round whose pairing is known, from a deterministic play-through with all real results fixed. */
  function knownMatches() {
    const flat = state.teams.map(() => state.teams.map(() => 0.5));
    const { trace } = state.stage.type === "playoffs"
      ? S.runPartialBracketScenario(flat, { fixed: state.results, rounds: state.stage.rounds })
      : S.runPartialScenario(flat, { fixed: state.results, series: state.stage.series });
    const open = App.completeRounds() + 1;
    return { open, rounds: [...new Set(trace.map((m) => m.round))].filter((r) => r <= open).map((r) => ({ r, matches: trace.filter((m) => m.round === r && m.key != null) })) };
  }

  function matchRow(m) {
    const official = state.shippedResults.has(m.key);
    const winner = state.results.has(m.key) ? state.results.get(m.key) : -1;
    const side = (i) => `<button type="button" class="rs-team ${winner === i ? "win" : winner >= 0 ? "lose" : ""}" data-key="${m.key}" data-team="${i}" aria-pressed="${winner === i}" ${official ? "disabled" : ""}
      title="${official ? t("drawer.officialTitle") : winner === i ? t("drawer.removeTitle") : th("drawer.recordTitle", { team: state.teams[i].name })}">
      <span class="tlogo">${teamLogo(i)}</span><span class="rs-name">${esc(state.teams[i].name)}</span></button>`;
    const bo = t("common.bo", { n: m.bo });
    const meta = state.stage.type === "playoffs" ? bo : `${m.record} · ${bo}`;
    return `<div class="rs-row ${official ? "official" : ""}">${side(m.a)}<span class="rs-meta">${official ? t("drawer.official") : meta}</span>${side(m.b)}</div>`;
  }

  function renderResultsDrawer() {
    if (!App.simulatable(state.stage)) return;
    $("officialResultActions").hidden = !App.hasOfficialPreset();
    $("clearRecordedResults").disabled = !state.results.size && !state.heldResults.length;
    const body = $("drawerBody"), focused = body.contains(document.activeElement) ? document.activeElement : null;
    const expanded = new Set([...body.querySelectorAll("details[open]")].map((el) => el.dataset.round));
    const currentRound = body.querySelector(".rs-round.current")?.dataset.round;
    const { open, rounds } = knownMatches();
    const last = state.stage.type === "playoffs" ? 3 : 5;
    const finished = open > last;
    $("resultsDrawer").setAttribute("aria-label", t("bracket.entryReal"));
    $("drawerTitle").textContent = finished ? t("drawer.stageResults", { stage: state.stage.label }) : App.roundT("drawer.title", open);
    const current = rounds.find((x) => x.r === open);
    const left = current ? current.matches.filter((m) => !state.results.has(m.key)).length : 0;
    $("drawerNote").innerHTML = [
      esc(t("drawer.realOnly")),
      finished ? t("drawer.allDone") : t("drawer.howTo", { left: left ? t("drawer.left", { n: left }) : "" }).replace(/\s+/g, " "),
      state.single.notice ? `<b>${esc(App.noticeText(state.single.notice))}</b>` : "",
    ].filter(Boolean).join(" ");
    const earlier = rounds.filter((x) => x.r < open).reverse();
    const focusedRound = focused?.closest("[data-round]")?.dataset.round;
    const advanced = Number(currentRound) < open;
    body.innerHTML =
      (current ? `<div class="rs-round current" data-round="${open}">${current.matches.map(matchRow).join("")}</div>` : "") +
      earlier.map((x) => `<details class="rs-past" data-round="${x.r}" ${expanded.has(String(x.r)) ? "open" : ""}><summary>${roundTitle(x.r)} <span class="muted">${x.matches.length}/${x.matches.length}</span></summary>
        <div class="collapse-body rs-round">${x.matches.map(matchRow).join("")}</div></details>`).join("");
    if (advanced) body.scrollTop = 0;
    if (focused) {
      const { key, team } = focused.dataset;
      const next = body.querySelector(".current button:not(:disabled)");
      if (advanced && focusedRound === currentRound && next) {
        next.focus({ preventScroll: true });
        return;
      }
      const same = key ? body.querySelector(`button[data-key="${key}"][data-team="${team}"]:not(:disabled)`)
        : focusedRound ? body.querySelector(`details[data-round="${focusedRound}"] > summary`) : null;
      if (same?.matches("button") && same.closest("details")) same.closest("details").open = true;
      (same ?? next ?? $("drawerClose")).focus({ preventScroll: true });
    }
  }

  function openResults(trigger = $("timeline").querySelector("[data-results-open]")) {
    if (isOpen()) return;
    opener = trigger;
    if (state.replay != null) App.setViewingPoint(App.completeRounds()); // results are entered at "now"
    state.single.notice = "";
    renderResultsDrawer();
    $("resultsDrawer").classList.add("open");
    $("resultsDrawer").setAttribute("aria-hidden", "false");
    $("scrim").hidden = false;
    requestAnimationFrame(() => {
      if (!isOpen()) return;
      $("scrim").classList.add("show");
      ($("drawerBody").querySelector(".current button:not(:disabled)") ?? $("drawerClose")).focus({ preventScroll: true });
    });
  }

  function closeResults() {
    const drawer = $("resultsDrawer");
    const restore = drawer.contains(document.activeElement) || document.activeElement === document.body;
    drawer.classList.remove("open");
    if (restore) {
      const target = opener?.isConnected && !opener.closest("[hidden]") ? opener : $("timeline").querySelector("[data-results-open]");
      target?.focus({ preventScroll: true });
    }
    drawer.setAttribute("aria-hidden", "true");
    opener = null;
    $("scrim").classList.remove("show");
    setTimeout(() => { if (!isOpen()) $("scrim").hidden = true; }, 300);
  }

  function bindResults() {
    $("loadOfficialResults").addEventListener("click", () => App.setPresetResults(true));
    $("clearRecordedResults").addEventListener("click", () => App.setPresetResults(false));
    $("drawerClose").addEventListener("click", closeResults);
    $("scrim").addEventListener("click", closeResults);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen()) closeResults(); });
    $("drawerBody").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-key]"); if (!btn || btn.disabled) return;
      const key = btn.dataset.key, team = +btn.dataset.team;
      App.setRealResult(key, team); // Refreshes qualification and repaints the open drawer after a committed edit.
    });
  }

  Object.assign(App, { openResults, closeResults, renderResultsDrawer, bindResults, resultsDrawerOpen: isOpen });
})();
