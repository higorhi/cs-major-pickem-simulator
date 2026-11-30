/* The shared, fixed-scale view of the stage's card probabilities. */
(() => {
  "use strict";

  const App = window.App;
  const { $, pct, state, t } = App;
  const { setAttr, setText } = App.trackingTicket;
  const ticks = [0, 25, 50, 75, 100], GLIDE_MS = 280;
  let ui;

  function mount(box) {
    const find = (selector) => box.querySelector(selector);
    const grid = find(".history-grid");
    grid.innerHTML = ticks.map((y) => `<line y1="${y}%" y2="${y}%"></line>`).join("");
    const axis = find(".history-axis");
    axis.innerHTML = ticks.map((y) => `<span class="num" style="top:${y}%"></span>`).join("");
    const view = find(".history-view"), scrub = find(".history-scrub"), lines = find(".history-lines");
    const plane = find(".history-plane"), plot = find(".history-plot"), points = find(".history-points"), legend = find(".history-legend");
    const pointOf = (node) => node?.closest(".history-point")?.dataset.point ?? null;
    plot.addEventListener("pointermove", (e) => {
      if (!ui.data || e.pointerType !== "mouse") return;
      let key = pointOf(e.target);
      if (plane.contains(e.target)) {
        const rect = plane.getBoundingClientRect(), cells = ui.data.points;
        const i = Math.floor((e.clientX - rect.left) / rect.width * cells.length);
        key = cells[Math.max(0, Math.min(cells.length - 1, i))].key;
      }
      if (ui.hoverPoint !== key) { ui.hoverPoint = key; paintInspection(); }
    });
    plot.addEventListener("pointerleave", () => { ui.hoverPoint = null; paintInspection(); });
    points.addEventListener("focusin", (e) => { ui.focusPoint = pointOf(e.target); paintInspection(); });
    points.addEventListener("focusout", (e) => { ui.focusPoint = pointOf(e.relatedTarget); paintInspection(); });
    points.addEventListener("click", (e) => {
      const key = pointOf(e.target);
      if (key == null) return;
      ui.pinnedPoint = ui.pinnedPoint === key ? null : key;
      paintInspection();
    });
    const rowOf = (node) => node?.closest(".history-legend li")?.dataset.series ?? null;
    legend.addEventListener("pointerover", (e) => {
      if (e.pointerType === "mouse") { ui.hoverSeries = rowOf(e.target); paintEmphasis(); }
    });
    legend.addEventListener("pointerleave", () => { ui.hoverSeries = null; paintEmphasis(); });
    legend.addEventListener("focusin", (e) => { ui.focusSeries = rowOf(e.target); paintEmphasis(); });
    legend.addEventListener("focusout", (e) => { ui.focusSeries = rowOf(e.relatedTarget); paintEmphasis(); });
    const chart = { axis, grid, lines, view, scrub, points, legend, rows: new Map(), plots: new Map(),
      frame: 0, reveals: new Map(), plotVisible: typeof IntersectionObserver === "undefined", metric: find(".history-metric"),
      title: find("#historyReadoutTitle"), viewLabel: find(".history-view-label") };
    if (typeof IntersectionObserver !== "undefined") {
      new IntersectionObserver(([entry]) => {
        chart.plotVisible = entry.intersectionRatio >= .15;
        if (chart.plotVisible) revealPlots(chart);
      }, { threshold: .15 }).observe(plane);
    }
    return chart;
  }

  const xAt = (i, count) => 100 * (i + .5) / count;
  const yAt = (chance) => 100 * (1 - chance);
  const svgNode = (tag) => document.createElementNS(ui.lines.namespaceURI, tag);

  function clearPlots() {
    if (ui.frame) cancelAnimationFrame(ui.frame);
    ui.frame = 0;
    ui.plots.clear();
    ui.reveals.clear();
    ui.lines.replaceChildren();
  }

  function pruneNodes(nodes, keep) {
    for (const [key, entry] of nodes) {
      if (keep.has(key)) continue;
      entry.node.remove();
      nodes.delete(key);
    }
  }

  function queueReveal(node, delay, segment) {
    if (!node.animate || App.reducedMotion()) return;
    node.classList.add("history-awaiting-reveal");
    ui.reveals.set(node, { delay, segment });
  }

  function revealPlots(chart) {
    const reduced = App.reducedMotion();
    for (const [node, { delay, segment }] of chart.reveals) {
      if (!chart.lines.contains(node)) continue;
      node.classList.remove("history-awaiting-reveal");
      if (reduced) continue;
      const frames = segment
        ? [{ strokeDasharray: "1 1", strokeDashoffset: 1, opacity: 0 }, { strokeDasharray: "1 1", strokeDashoffset: 0, opacity: 1 }]
        : [{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "translateY(0)" }];
      const animation = node.animate(frames, { duration: segment ? 380 : 240, delay, easing: "ease-out", fill: "backwards" });
      animation.id = segment ? "history-draw" : "history-point-in";
    }
    chart.reveals.clear();
  }

  function syncPlots(series, points, animate) {
    pruneNodes(ui.plots, series);
    const now = performance.now();
    for (const [index, { color, values }] of series) {
      let plot = ui.plots.get(index);
      const card = state.cards[index];
      if (!plot || plot.card !== card) {
        plot?.node.remove();
        const node = svgNode("g"), lines = svgNode("g"), circles = svgNode("g");
        setAttr(node, "class", "history-series");
        node.dataset.series = index;
        node.append(lines, circles);
        ui.lines.append(node);
        ui.plots.set(index, plot = { card, node, lines, circles, dots: new Map(), segments: new Map() });
      }
      setAttr(plot.node, "style", `color:${color}`);
      const keepDots = new Set(), keepSegments = new Set();
      let revealDelay = 0;
      for (const [i, { key }] of points.entries()) {
        const chance = values[i];
        if (chance == null) continue;
        const x = xAt(i, points.length), y = yAt(chance);
        keepDots.add(key);
        const previous = points[i - 1]?.key;
        const segmentKey = previous != null && values[i - 1] != null ? `${previous}:${key}` : null;
        let dot = plot.dots.get(key);
        if (!dot) {
          const node = svgNode("circle");
          node.dataset.point = key;
          setAttr(node, "r", "4");
          plot.circles.append(node);
          plot.dots.set(key, dot = { node, x, y });
          queueReveal(node, segmentKey ? revealDelay + 130 : 0, false);
        }
        if (!animate) { dot.x = x; dot.y = y; dot.glide = null; }
        else if (dot.targetX !== x || dot.targetY !== y) {
          dot.glide = (dot.x !== x || dot.y !== y) ? { x: dot.x, y: dot.y, started: now } : null;
        }
        dot.targetX = x; dot.targetY = y;
        if (!segmentKey) continue;
        keepSegments.add(segmentKey);
        if (!plot.segments.has(segmentKey)) {
          const node = svgNode("line");
          setAttr(node, "pathLength", "1");
          plot.lines.append(node);
          plot.segments.set(segmentKey, { node, a: plot.dots.get(previous), b: dot });
          queueReveal(node, revealDelay, true);
          revealDelay += 80;
        }
      }
      pruneNodes(plot.segments, keepSegments);
      pruneNodes(plot.dots, keepDots);
    }
    paintPlots(now);
  }

  function paintPlots(now) {
    let moving = false;
    const reduce = App.reducedMotion();
    for (const { dots, segments } of ui.plots.values()) {
      for (const dot of dots.values()) {
        if (dot.glide) {
          const progress = reduce ? 1 : Math.max(0, Math.min(1, (now - dot.glide.started) / GLIDE_MS));
          if (progress >= 1) { dot.x = dot.targetX; dot.y = dot.targetY; dot.glide = null; }
          else {
            const eased = progress * progress * (3 - 2 * progress);
            dot.x = dot.glide.x + (dot.targetX - dot.glide.x) * eased;
            dot.y = dot.glide.y + (dot.targetY - dot.glide.y) * eased;
            moving = true;
          }
        }
        setAttr(dot.node, "cx", `${dot.x}%`);
        setAttr(dot.node, "cy", `${dot.y}%`);
      }
      // Connect the moving positions, not their targets, so lines and dots never separate.
      for (const { node, a, b } of segments.values()) {
        setAttr(node, "x1", `${a.x}%`); setAttr(node, "y1", `${a.y}%`);
        setAttr(node, "x2", `${b.x}%`); setAttr(node, "y2", `${b.y}%`);
      }
    }
    if (moving && !ui.frame) ui.frame = requestAnimationFrame((time) => {
      ui.frame = 0;
      paintPlots(time);
    });
  }

  const setX = (line, x) => { setAttr(line, "x1", `${x}%`); setAttr(line, "x2", `${x}%`); };

  function shortLabel({ key, round, label }) {
    if (key === "live") return label;
    if (round === 0) return t("trend.lockShort");
    if (state.stage.type === "playoffs") {
      return round === 1 ? t("trend.qfShort") : round === 2 ? t("trend.sfShort") : label;
    }
    return round === 5 ? label : t("trend.roundShort", { n: round });
  }

  function paintPoints(points, viewing) {
    while (ui.points.children.length < points.length) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "history-point";
      button.setAttribute("aria-controls", "historyReadout");
      button.innerHTML = '<span class="history-full" aria-hidden="true"></span><span class="history-short" aria-hidden="true"></span>';
      ui.points.append(button);
    }
    for (const [i, button] of Array.from(ui.points.children).entries()) {
      const point = points[i];
      button.hidden = !point;
      if (!point) continue;
      button.dataset.point = point.key;
      setAttr(button, "aria-label", point.label);
      setAttr(button, "title", point.label);
      setAttr(button, "aria-current", String(point.key === viewing));
      setText(button.firstElementChild, point.label);
      setText(button.lastElementChild, shortLabel(point));
      button.classList.toggle("is-viewing", point.key === viewing);
    }
  }

  function syncLegend(series) {
    for (const [index, row] of ui.rows) {
      if (series.has(index)) continue;
      row.remove();
      ui.rows.delete(index);
    }
    let next = ui.legend.firstElementChild;
    for (const [index, { name, color }] of series) {
      let row = ui.rows.get(index);
      if (!row) {
        row = document.createElement("li");
        row.tabIndex = 0;
        row.dataset.series = index;
        row.innerHTML = '<i aria-hidden="true"></i><span></span><b class="num"></b>';
        ui.rows.set(index, row);
      }
      if (row !== next) ui.legend.insertBefore(row, next);
      next = row.nextElementSibling;
      row.style.setProperty("--series-color", color);
      setText(row.children[1], name);
    }
  }

  function paintEmphasis() {
    const index = ui.hoverSeries ?? ui.focusSeries;
    const selected = index == null ? null : ui.lines.querySelector(`[data-series="${index}"]`);
    for (const line of ui.lines.children) {
      line.classList.toggle("is-muted", !!selected && line !== selected);
      line.classList.toggle("is-emphasized", line === selected);
    }
    if (selected && selected !== ui.lines.lastElementChild) ui.lines.append(selected);
  }

  function paintInspection() {
    if (!ui.data) return;
    const { points, viewing, series } = ui.data;
    const key = ui.hoverPoint ?? ui.focusPoint ?? ui.pinnedPoint ?? viewing;
    const i = points.findIndex((point) => point.key === key);
    if (i < 0) return;
    ui.scrub.toggleAttribute("hidden", key === viewing);
    setX(ui.scrub, xAt(i, points.length));
    for (const button of ui.points.children) {
      button.classList.toggle("is-inspected", !button.hidden && button.dataset.point === key);
      setAttr(button, "aria-pressed", String(!button.hidden && button.dataset.point === ui.pinnedPoint));
    }
    setText(ui.title, t("trend.readout", { point: points[i].label }));
    for (const [index, { values }] of series) {
      const row = ui.rows.get(index), value = values[i];
      row.classList.toggle("is-pending", value == null);
      setText(row.lastElementChild, value == null ? t("trend.simulating") : pct(value));
    }
  }

  function renderProbabilityHistory(data) {
    const box = $("probabilityHistory");
    box.hidden = !data;
    if (!data && !ui) return;
    ui ??= mount(box);
    const stage = `${state.event.id}/${state.stage.id}`;
    if (stage !== ui.stage) {
      ui.stage = stage;
      ui.data = null;
      clearPlots();
      ui.hoverSeries = ui.focusSeries = null;
      box.open = true;
    }
    if (!data || data.viewing !== ui.data?.viewing) {
      ui.hoverPoint = ui.focusPoint = ui.pinnedPoint = null;
    } else {
      for (const field of ["hoverPoint", "focusPoint", "pinnedPoint"]) {
        if (!data.points.some(({ key }) => key === ui[field])) ui[field] = null;
      }
    }
    ui.data = data;
    if (!data) { clearPlots(); return; }
    const { points, viewing, series } = data;
    const count = points.length;
    box.style.setProperty("--history-points", count);
    ticks.forEach((y, i) => setText(ui.axis.children[i], pct(1 - y / 100, 0)));
    setText(ui.metric, state.stage.type === "playoffs" ? t("trend.playoffMetric") : t("trend.swissMetric", { n: state.target }));
    const viewed = points.findIndex(({ key }) => key === viewing);
    setX(ui.view, xAt(viewed, count));
    setText(ui.viewLabel, t("timeline.viewing", { point: points[viewed].label }));
    for (const line of ui.grid.children) {
      setAttr(line, "x1", `${xAt(0, count)}%`);
      setAttr(line, "x2", `${xAt(count - 1, count)}%`);
    }
    const showingPlot = box.open && !box.closest(".tab")?.hidden;
    syncPlots(series, points, showingPlot && !App.reducedMotion());
    if (showingPlot && ui.plotVisible && ui.reveals.size) revealPlots(ui);
    else for (const node of ui.reveals.keys()) if (!ui.lines.contains(node)) ui.reveals.delete(node);
    paintPoints(points, viewing);
    syncLegend(series);
    paintEmphasis();
    paintInspection();
  }

  App.renderProbabilityHistory = renderProbabilityHistory;
})();
