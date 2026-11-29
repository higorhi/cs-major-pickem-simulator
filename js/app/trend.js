/* Chance over time: each card’s headline chance at every reached timeline point, computed in the background. */
(() => {
  "use strict";

  const App = window.App;
  const { S, pct, t, state, CARD_COLORS } = App;
  const trend = { token: 0 };
  const W = 132, H = 38, PAD = 5;
  const compact = window.matchMedia("(max-width: 600px)");
  compact.addEventListener("change", () => {
    document.querySelectorAll(".trend-inspect").forEach((panel) => { panel.hidden = !compact.matches; });
  });

  function trendTimeline() {
    const done = App.completeRounds();
    const points = Array.from({ length: done + 1 }, (_, round) => ({
      key: String(round), round, label: App.timelinePointLabel(round), fixed: S.resultsUpTo(state.results, round),
    }));
    if (state.results.size > points.at(-1).fixed.size) {
      points.push({ key: "live", label: t("tracking.live"), fixed: new Map(state.results) });
    }
    const viewing = state.replay == null ? points.at(-1).key : String(App.viewingPoint());
    return { points, viewing };
  }

  /** Fills the run cache for every reached point that is missing, one at a time in the background. */
  async function scheduleTrend() {
    const token = ++trend.token, stage = state.stage;
    if (!App.modelReady()) return;
    const key = App.sweepKey(state.results), { points } = trendTimeline();
    renderTrend();
    for (const { fixed } of points) {
      if (App.cachedRun(fixed)) continue;
      await App.getRun(fixed);
      if (token !== trend.token || state.stage !== stage || !App.modelReady() || App.sweepKey(state.results) !== key) return;
      renderTrend();
    }
  }

  function cardValue(card, sweep) {
    if (card.picks) return App.playoffForecast(card, sweep)?.all ?? null;
    return App.swissForecast(card, sweep)?.pAtLeast ?? null;
  }

  function paintInspection(panel, active) {
    const { setText } = App.trackingTicket;
    for (const button of panel.firstElementChild.children) button.classList.toggle("is-inspected", button === active);
    setText(panel.lastElementChild, active?.getAttribute("aria-label") ?? "");
  }

  function updateSparkline(el, values, view, color, labels, tracking) {
    el.hidden = values.length < 2;
    if (el.hidden) return;
    const { setAttr, setText } = App.trackingTicket;
    if (!el.firstElementChild) {
      el.innerHTML = `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img"><g class="spark-lines"></g><g class="spark-dots"></g></svg><span class="spark-k"></span>
        <div class="trend-inspect" hidden><div class="trend-points" role="group"></div><span class="trend-value" aria-hidden="true"></span></div>`;
      const panel = el.lastElementChild;
      panel.hidden = !compact.matches;
      const inspect = ({ target }) => {
        if (!target.matches(".trend-point") || target.disabled) return;
        panel.dataset.inspected = target.dataset.trendPoint;
        paintInspection(panel, target);
      };
      panel.addEventListener("focusin", inspect);
      panel.addEventListener("click", inspect);
    }
    const svg = el.firstElementChild, panel = el.lastElementChild, buttons = panel.firstElementChild;
    setAttr(buttons, "aria-label", t("trend.label"));
    const make = (tag) => document.createElementNS(svg.namespaceURI, tag);
    const lines = svg.querySelector(".spark-lines"), dots = svg.querySelector(".spark-dots");
    while (dots.children.length < values.length) {
      const dot = make("circle");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "trend-point";
      button.dataset.trendPoint = String(dots.children.length);
      buttons.append(button);
      dot.append(make("title")); dots.append(dot);
      if (dots.children.length > 1) lines.append(make("polyline"));
    }
    const known = values.filter((v) => v != null);
    const lo = Math.min(...known, 1), span = Math.max(0.05, Math.max(...known, 0) - lo);
    const points = values.map((v, i) => [
      (PAD + i / (values.length - 1) * (W - 2 * PAD)).toFixed(1),
      (v == null ? H / 2 : H - PAD - (v - lo) / span * (H - 2 * PAD)).toFixed(1),
    ]);
    let currentLabel = "";
    for (const [i, dot] of [...dots.children].entries()) {
      const point = points[i], button = buttons.children[i];
      button.hidden = !point;
      dot.toggleAttribute("hidden", !point);
      if (i > 0) {
        const line = lines.children[i - 1];
        const visible = point && values[i] != null && values[i - 1] != null;
        line.toggleAttribute("hidden", !visible);
        if (visible) {
          setAttr(line, "points", `${points[i - 1].join(",")} ${point.join(",")}`);
          setAttr(line, "style", `stroke:${color}`);
        }
      }
      if (!point) continue;
      const pending = values[i] == null, selected = view === i;
      dot.classList.toggle("cur", selected);
      dot.classList.toggle("pending", pending);
      setAttr(dot, "style", `${pending ? "" : `fill:${color};`}${tracking ? "animation:none;" : ""}`);
      setAttr(dot, "cx", point[0]); setAttr(dot, "cy", point[1]);
      setAttr(dot, "r", selected ? "4.2" : pending ? "2.4" : "2.6");
      const label = pending ? t("trend.pending", { point: labels[i] }) : `${labels[i]}: ${pct(values[i])}`;
      setText(dot.firstElementChild, label);
      setText(button, labels[i]);
      setAttr(button, "aria-label", label);
      button.disabled = pending;
      if (selected) currentLabel = label;
    }
    setAttr(svg, "aria-label", `${t("trend.label")}${currentLabel ? ` · ${currentLabel}` : ""}`);
    setText(svg.nextElementSibling, `${labels[0]} → ${labels.at(-1).replace(/^./, (x) => x.toLowerCase())}${known.length < values.length ? " · " + t("trend.simulating") : ""}`);
    const inspected = panel.dataset.inspected;
    if (inspected != null && (inspected >= values.length || values[inspected] == null)) delete panel.dataset.inspected;
    paintInspection(panel, buttons.children[panel.dataset.inspected ?? view]);
  }

  function renderTrend(tracking) {
    const els = [...document.querySelectorAll("#cards .trend")];
    if (!App.modelReady()) {
      els.forEach((el) => { el.hidden = true; });
      App.renderProbabilityHistory?.(null);
      return;
    }
    if (tracking === undefined && els[0]?.closest(".pcard").querySelector(".tracking-headline")) {
      App.trackingTicket.updateHeaders(() => renderTrend(App.trackingContext()));
      return;
    }
    const { points, viewing } = trendTimeline();
    // The ticket includes the partial Live point only when tracking Live.
    const sparkPoints = points.filter(({ key }) => key !== "live" || (tracking?.live && key === viewing));
    const view = sparkPoints.findIndex(({ key }) => key === viewing);
    const sparkView = view === -1 ? sparkPoints.length - 1 : view;
    const labels = sparkPoints.map(({ label }, i) => i === sparkView && tracking ? App.trackingTicket.pointLabel(tracking) : label);
    const series = new Map();
    if (points.length >= 2) {
      const sweeps = points.map(({ fixed }) => App.cachedRun(fixed));
      state.cards.forEach((card, index) => {
        if (!App.cardComplete(card)) return;
        series.set(index, { name: card.name, color: CARD_COLORS[index % CARD_COLORS.length],
          values: sweeps.map((sweep) => cardValue(card, sweep)) });
      });
    }
    App.renderProbabilityHistory?.(series.size >= 2 ? { points, viewing, series } : null);
    els.forEach((el) => {
      const line = series.get(+el.dataset.card);
      if (!line) { el.hidden = true; return; }
      updateSparkline(el, line.values.slice(0, sparkPoints.length), sparkView, line.color, labels, !!tracking);
    });
  }

  Object.assign(App, { scheduleTrend, renderTrend, trendTimeline });
})();
