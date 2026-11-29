/* Stage timeline: real progress through a stage and the viewing point that drives every page. */
(() => {
  "use strict";

  const App = window.App;
  const { S, $, t, state, requestMany, simulatable } = App;

  const isPlayoffs = () => state.stage.type === "playoffs";
  const lastRound = () => (isPlayoffs() ? 3 : 5);
  /**
   * A sentence about one round: `${base}.swiss` with {n}, or `${base}.po1`..`.po3` for the playoffs. Whole sentences
   * per round, because some languages inflect around round names ("da rodada 3", "das quartas").
   */
  const roundT = (base, r, values = {}) => (isPlayoffs() ? t(`${base}.po${r}`, values) : t(`${base}.swiss`, { n: r, ...values }));
  const pointLabel = (r) => {
    if (r === 0) return t("timeline.lock");
    if (r === lastRound()) return t("timeline.final");
    return isPlayoffs() ? t("timeline.afterPo" + r) : t("timeline.afterR", { n: r });
  };

  /** Rounds fully decided by real results (0 = none). */
  function completeRounds() {
    const { openRound } = isPlayoffs() ? S.settleBracket(state.results)
      : S.settleFixed(state.teams.map(() => state.teams.map(() => 0.5)), state.results, state.stage.series);
    return Math.min(lastRound(), openRound - 1);
  }

  /** Point used on the track; null replay means Live, including unfinished rounds' entered results. */
  const viewingPoint = () => state.replay ?? completeRounds();
  const stageKey = () => JSON.stringify([state.event?.id, state.stage?.id, state.stage?.keys, App.modelReady()]);
  const onPicks = () => (App.currentPage?.() ?? document.querySelector('.tab-btn[aria-selected="true"]')?.dataset.tab ?? "picks") === "picks";
  let ui, range = null, selecting = false, first = null, gesture = null, suppressClick = false;

  function timelineRange() {
    return App.modelReady() && range && ui?.key === stageKey() && state.replay === range[1] ? [...range] : null;
  }

  function mount(box, key, last) {
    box.innerHTML = `
      <div class="tl-track" style="--count:${last + 1}">
        <span class="tl-halo" aria-hidden="true"></span>
        ${Array.from({ length: last + 1 }, (_, r) => `<button type="button" class="tl-pt${r === 0 ? " lock" : ""}" data-point="${r}"><i aria-hidden="true"></i><span></span></button>`).join("")}
      </div>
      <button type="button" class="btn" data-results-open></button>
      <div class="tl-summary">
        <b class="tl-view"></b><span class="tl-progress"></span><button type="button" class="linkbtn" data-live></button>
        <div class="tl-compare" inert>
          <div class="tl-compare-clip"><div class="tl-compare-body">
            <div class="tl-actions">
              <button type="button" class="btn small" data-compare aria-describedby="tl-guidance"></button>
              <button type="button" class="btn small" data-clear-range></button>
              <p class="tl-selection" role="status"><span class="tl-range-label"></span><span class="tl-prompt"></span></p>
            </div>
            <p class="note" id="tl-guidance"></p>
          </div></div>
        </div>
      </div>`;
    const find = (selector) => box.querySelector(selector);
    return {
      key, track: find(".tl-track"), halo: find(".tl-halo"), points: [...box.querySelectorAll("[data-point]")],
      results: find("[data-results-open]"), view: find(".tl-view"), progress: find(".tl-progress"), live: find("[data-live]"),
      comparison: find(".tl-compare"), compare: find("[data-compare]"), clear: find("[data-clear-range]"),
      rangeLabel: find(".tl-range-label"), prompt: find(".tl-prompt"), guidance: find("#tl-guidance"),
    };
  }

  function text(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  function paintRange() {
    const dragging = gesture?.dragging;
    const start = dragging ? gesture.start : null;
    const end = dragging ? gesture.end ?? start : null;
    const bounds = dragging ? [Math.min(start, end), Math.max(start, end)] : (ui.comparison.inert ? null : range);
    ui.points.forEach((point, r) => {
      point.classList.toggle("in-range", !!bounds && r >= bounds[0] && r < bounds[1]);
      point.classList.toggle("range-end", !!bounds && (r === bounds[0] || r === bounds[1]));
      point.classList.toggle("range-anchor", !dragging && first === r);
    });
    ui.track.classList.toggle("previewing", !!dragging);
  }

  function paintComparison() {
    ui.compare.setAttribute("aria-pressed", String(selecting));
    ui.clear.hidden = !range;
    text(ui.rangeLabel, range ? t("tracking.comparing", { from: pointLabel(range[0]), to: pointLabel(range[1]) }) : "");
    text(ui.prompt, !selecting ? "" : first == null ? t("timeline.compareFirst") : t("timeline.compareSecond", { point: pointLabel(first) }));
    paintRange();
  }

  function renderTimeline() {
    const box = $("timeline"), key = stageKey();
    if (ui && ui.key !== key) {
      cancelGesture();
      range = null; selecting = false; first = null; ui = null;
    }
    if (!state.stage || !simulatable(state.stage)) { box.hidden = true; return; }
    box.hidden = false;
    App.renderStageBar();
    const done = completeRounds(), view = state.replay ?? done, last = lastRound(), picks = onPicks();
    const played = state.results.size, total = state.stage.totalMatches, finished = played >= total;
    const live = state.replay == null, current = !live || !picks;
    if (!ui) ui = mount(box, key, last);
    const compare = picks && App.modelReady();
    if (!compare || done < 1 || (first != null && first > done)) {
      cancelGesture();
      selecting = false; first = null;
    }
    if (!timelineRange() || range[1] > done) range = null;

    ui.track.style.setProperty("--played", (done / last).toFixed(3));
    ui.halo.style.setProperty("--at", view);
    ui.halo.hidden = !current;
    ui.points.forEach((point, r) => {
      const reached = r <= done, selected = current && r === view;
      point.classList.toggle("reached", reached);
      point.classList.toggle("current", selected);
      point.setAttribute("aria-disabled", String(!reached));
      point.setAttribute("aria-current", String(selected));
      point.title = reached ? (r === 0 ? t("timeline.showLock") : r === last ? t("timeline.showAll") : roundT("timeline.showAfter", r))
        : roundT("timeline.enterFirst", done + 1);
      text(point.lastElementChild, pointLabel(r));
    });
    ui.results.classList.toggle("primary", !finished);
    ui.results.title = finished ? t("timeline.reviewTitle") : "";
    text(ui.results, finished ? t("timeline.review") : roundT("timeline.enter", done + 1));
    text(ui.view, live ? t("tracking.live") : t("timeline.viewing", { point: pointLabel(view) }));
    const progress = played ? t("timeline.played", { n: played, total }) : t("timeline.nothing");
    const simulated = App.modelReady() && view < last && !(view === done && finished) ? " · " + t(view === 0 && (!live || !played) ? "timeline.allSimulated" : "timeline.laterSimulated") : "";
    text(ui.progress, ` · ${progress}${simulated}`);
    text(ui.live, t("timeline.backToLatest"));
    ui.live.hidden = live;
    ui.comparison.inert = !compare;
    ui.compare.disabled = !compare || done < 1;
    text(ui.compare, t("timeline.compare"));
    text(ui.clear, t("timeline.clearComparison"));
    text(ui.guidance, t("tracking.guidance"));
    paintComparison();
  }

  function updateView(replay) {
    state.replay = replay;
    renderTimeline();
    App.renderScenario(); App.renderPickem();
        if (App.modelReady()) requestMany(0);
  }

  /** External callers can still restore Live by passing completeRounds(). */
  function setViewingPoint(r, { exact = false } = {}) {
    const done = completeRounds();
    if (!Number.isInteger(r) || r < 0 || r > done) return;
    cancelGesture();
    range = null; selecting = false; first = null;
    updateView(!exact && r === done ? null : r);
  }

  function commitRange(a, b) {
    const end = Math.max(a, b);
    if (!App.modelReady() || a === b || end > completeRounds()) return;
    range = [Math.min(a, b), end];
    selecting = false; first = null;
    updateView(end);
  }

  function cancelGesture(suppress = true) {
    if (!gesture) return;
    const { id, point } = gesture;
    gesture = null;
    if (suppress) suppressClick = true;
    if (point.hasPointerCapture(id)) point.releasePointerCapture(id);
    paintRange();
  }

  function bindTimeline() {
    const box = $("timeline");
    const compact = window.matchMedia("(max-width: 600px)");
    compact.addEventListener("change", (e) => { if (e.matches) cancelGesture(); });
    const pointOf = (node) => node?.closest(".tl-pt[data-point]");
    const reached = (point) => point && box.contains(point) && point.classList.contains("reached");
    const hit = (e) => {
      const point = pointOf(document.elementFromPoint(e.clientX, e.clientY));
      return reached(point) ? +point.dataset.point : null;
    };
    const moved = (e) => Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) >= 5;
    const nudge = (point) => {
      point.classList.remove("nudge"); void point.offsetWidth; point.classList.add("nudge");
    };

    // Wide mouse only: compact and touch users share the native button path with the keyboard.
    window.addEventListener("pointerdown", () => { suppressClick = false; }, true);
    box.addEventListener("pointerdown", (e) => {
      const point = pointOf(e.target);
      if (compact.matches || !e.isPrimary || e.pointerType !== "mouse" || e.button !== 0 || !reached(point) || !onPicks() || ui.compare.disabled) return;
      gesture = { point, id: e.pointerId, start: +point.dataset.point, x: e.clientX, y: e.clientY, dragging: false, end: null };
    });
    window.addEventListener("pointermove", (e) => {
      if (gesture?.id !== e.pointerId) return;
      if (!(e.buttons & 1)) { cancelGesture(); return; }
      const wasDragging = gesture.dragging;
      if (!wasDragging) {
        if (!moved(e)) return;
        gesture.dragging = true;
        gesture.point.setPointerCapture(e.pointerId);
      }
      const end = hit(e);
      if (!wasDragging || gesture.end !== end) { gesture.end = end; paintRange(); }
    });
    window.addEventListener("pointerup", (e) => {
      if (gesture?.id !== e.pointerId || e.button !== 0) return;
      const dragged = gesture.dragging || moved(e), start = gesture.start;
      const end = dragged ? hit(e) : null;
      cancelGesture(dragged);
      if (end != null && start !== end && onPicks()) commitRange(start, end);
    });
    const pointerCanceled = (e) => { if (gesture?.id === e.pointerId) cancelGesture(); };
    window.addEventListener("pointercancel", pointerCanceled);
    box.addEventListener("lostpointercapture", pointerCanceled);
    window.addEventListener("blur", () => cancelGesture());
    window.addEventListener("click", (e) => {
      // After capture the browser can send a click to the original point even for an invalid release.
      if (!suppressClick || e.detail === 0) return;
      suppressClick = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || (!selecting && !gesture)) return;
      e.preventDefault();
      const returnFocus = compact.matches && selecting && ui.points.includes(document.activeElement);
      cancelGesture();
      selecting = false; first = null;
      paintComparison();
      if (returnFocus) ui.compare.focus();
    });
    box.addEventListener("click", (e) => {
      const pt = pointOf(e.target), picks = onPicks();
      if (pt) {
        const r = +pt.dataset.point;
        if (!reached(pt) || (picks && selecting && r === first)) { nudge(pt); return; }
        if (picks && selecting) {
          if (first == null) { first = r; paintComparison(); }
          else commitRange(first, r);
        } else setViewingPoint(r, { exact: picks });
        return;
      }
      if (e.target.closest("[data-live]")) {
        setViewingPoint(completeRounds());
        ui.points[viewingPoint()].focus({ preventScroll: true });
      } else if (picks && e.target.closest("[data-compare]") && !ui.compare.disabled) {
        selecting = !selecting; first = null;
        paintComparison();
        if (compact.matches && selecting && e.detail === 0) ui.points[0].focus();
      } else if (picks && App.modelReady() && e.target.closest("[data-clear-range]")) {
        range = null; selecting = false; first = null;
        paintComparison();
        ui.compare.focus({ preventScroll: true });
        App.renderPickem();
      } else if (e.target.closest("[data-results-open]")) {
        selecting = false; first = null;
        paintComparison();
        App.openResults();
      }
    });
  }

  Object.assign(App, { renderTimeline, bindTimeline, viewingPoint, completeRounds, timelinePointLabel: pointLabel, roundT, setViewingPoint, timelineRange });
})();
