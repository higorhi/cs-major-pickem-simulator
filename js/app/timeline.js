/* Stage timeline: real progress through a stage and the viewing point that drives every page. */
(() => {
  "use strict";

  const App = window.App;
  const { S, $, esc, state, requestMany, simulatable } = App;

  const isPlayoffs = () => state.stage.type === "playoffs";
  const lastRound = () => (isPlayoffs() ? 3 : 5);
  const roundName = (r) => (isPlayoffs() ? ["quarterfinals", "semifinals", "grand final"][r - 1] : `round ${r}`);
  const pointLabel = (r) => {
    if (r === 0) return "Picks lock";
    if (r === lastRound()) return "Final";
    return isPlayoffs() ? ["After QF", "After SF"][r - 1] : `After R${r}`;
  };

  /** Rounds fully decided by real results (0 = none). */
  function completeRounds() {
    const { openRound } = isPlayoffs() ? S.settleBracket(state.results)
      : S.settleFixed(state.teams.map(() => state.teams.map(() => 0.5)), state.results, state.stage.series);
    return Math.min(lastRound(), openRound - 1);
  }

  /** Point currently viewed: the replay round, or the latest complete round. */
  const viewingPoint = () => (state.replay == null ? completeRounds() : state.replay);
  const motion = { played: null, halo: null, stage: null, signature: null };

  function renderTimeline() {
    const box = $("timeline");
    if (!state.stage || !simulatable(state.stage)) { box.hidden = true; return; }
    box.hidden = false;
    App.renderStageBar();
    const done = completeRounds(), view = viewingPoint(), last = lastRound();
    const played = state.results.size, total = state.stage.totalMatches;
    const finished = played >= total;
    const points = [...Array(last + 1).keys()];
    const fraction = done / last;
    // Skip identical redraws so an animation in flight is not replaced.
    const signature = JSON.stringify([state.event.id, state.stage.id, done, view, played, state.replay]);
    if (signature === motion.signature && box.firstElementChild) return;
    motion.signature = signature;
    const button = finished
      ? `<button class="btn" data-results-open title="See or correct the results">Review results</button>`
      : `<button class="btn primary" data-results-open>+ Enter ${esc(roundName(done + 1))} results</button>`;
    box.innerHTML = `
      <div class="tl-track" style="--played:${(motion.stage === state.stage.id && motion.played != null ? motion.played : fraction).toFixed(3)}; --count:${points.length}">
        <span class="tl-halo" style="--at:${motion.stage === state.stage.id && motion.halo != null ? motion.halo : view}"></span>
        ${points.map((r) => {
          const reached = r <= done;
          const cls = [r === 0 ? "lock" : "", reached ? "reached" : "", r === view ? "current" : ""].join(" ");
          const title = reached ? `Show the stage ${r === 0 ? "at picks lock (before any result)" : r === last ? "with every result" : "after " + roundName(r)}`
            : `Enter ${roundName(done + 1)} results first`;
          return `<button class="tl-pt ${cls}" data-point="${r}" ${reached ? "" : 'aria-disabled="true"'} aria-current="${r === view}" title="${title}"><i></i><span>${pointLabel(r)}</span></button>`;
        }).join("")}
      </div>
      ${button}
      <p class="tl-summary">Viewing <b>${pointLabel(view).replace(/^./, (c) => c.toLowerCase())}</b> · ${played ? `${played} of ${total} matches played` : "nothing played yet"}${
        view < last && !(view === done && finished) ? (view === 0 ? " · everything is simulated" : " · later rounds are simulated") : ""}${
        state.replay != null && view < done ? ` · <button class="linkbtn" data-point="${done}">back to latest</button>` : ""}</p>`;
    // Glide the progress fill and the viewing halo from where they were (the track is re-rendered each time).
    const track = box.querySelector(".tl-track"), halo = box.querySelector(".tl-halo");
    requestAnimationFrame(() => { track.style.setProperty("--played", fraction.toFixed(3)); halo.style.setProperty("--at", view); });
    Object.assign(motion, { played: fraction, halo: view, stage: state.stage.id });
  }

  function setViewingPoint(r) {
    const done = completeRounds();
    if (r > done) return;
    state.replay = r === done ? null : r;
    state.single.notice = "";
    renderTimeline();
    App.renderScenario(); App.renderPickem(); requestMany(0);
  }

  function bindTimeline() {
    $("timeline").addEventListener("click", (e) => {
      const pt = e.target.closest("[data-point]");
      if (pt) {
        if (pt.getAttribute("aria-disabled") === "true") {
          pt.classList.remove("nudge"); void pt.offsetWidth; pt.classList.add("nudge");
          return;
        }
        setViewingPoint(+pt.dataset.point);
        return;
      }
      if (e.target.closest("[data-results-open]")) App.openResults();
    });
  }

  Object.assign(App, { renderTimeline, bindTimeline, viewingPoint, completeRounds, timelinePointLabel: pointLabel, setViewingPoint });
})();
