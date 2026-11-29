/* The shared, fixed-scale view of the stage's card probabilities. */
(() => {
  "use strict";

  const App = window.App;
  const { $, pct, state, t } = App;
  const { setAttr, setText } = App.trackingTicket;
  const ticks = [0, 25, 50, 75, 100];
  let ui;

  function mount(box) {
    const find = (selector) => box.querySelector(selector);
    find(".history-grid").innerHTML = ticks.map((y) =>
      `<line x1="0%" x2="100%" y1="${y}%" y2="${y}%"></line>`).join("");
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
    return { axis, lines, view, scrub, points, legend, rows: new Map(), metric: find(".history-metric"),
      title: find("#historyReadoutTitle"), viewLabel: find(".history-view-label") };
  }

  const xAt = (i, count) => `${100 * i / (count - 1)}%`;
  const yAt = (chance) => `${100 * (1 - chance)}%`;
  function plotSeries(series, count) {
    return Array.from(series, ([index, { color, values }]) => {
      const segments = [], dots = [];
      values.forEach((chance, i) => {
        if (chance == null) return;
        const x = xAt(i, count), y = yAt(chance);
        dots.push(`<circle cx="${x}" cy="${y}" r="4"></circle>`);
        if (i > 0 && values[i - 1] != null) {
          segments.push(`<line x1="${xAt(i - 1, count)}" y1="${yAt(values[i - 1])}" x2="${x}" y2="${y}"></line>`);
        }
      });
      return `<g class="history-series" data-series="${index}" style="color:${color}">${segments.join("")}${dots.join("")}</g>`;
    }).join("");
  }

  const setX = (line, x) => { setAttr(line, "x1", x); setAttr(line, "x2", x); };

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
    if (!data) return;
    const { points, viewing, series } = data;
    const count = points.length;
    box.style.setProperty("--history-points", count);
    ticks.forEach((y, i) => setText(ui.axis.children[i], pct(1 - y / 100, 0)));
    setText(ui.metric, state.stage.type === "playoffs" ? t("trend.playoffMetric") : t("trend.swissMetric", { n: state.target }));
    const viewed = points.findIndex(({ key }) => key === viewing);
    setX(ui.view, xAt(viewed, count));
    setText(ui.viewLabel, t("timeline.viewing", { point: points[viewed].label }));
    const markup = plotSeries(series, count);
    if (markup !== ui.markup) {
      ui.lines.innerHTML = markup;
      ui.markup = markup;
    }
    paintPoints(points, viewing);
    syncLegend(series);
    paintEmphasis();
    paintInspection();
  }

  App.renderProbabilityHistory = renderProbabilityHistory;
})();
