/* Chance over time: each card’s headline chance at every reached timeline point, computed in the background. */
(() => {
  "use strict";

  const App = window.App;
  const { S, N, pct, esc, t, state, CARD_COLORS } = App;
  const trend = { token: 0 };

  /** Fills the run cache for every reached point that is missing, one at a time in the background. */
  async function scheduleTrend() {
    if (!state.stage || !App.simulatable(state.stage)) return;
    const token = ++trend.token, done = App.completeRounds();
    renderTrend();
    for (let r = 0; r <= done; r++) {
      const fixed = S.resultsUpTo(state.results, r);
      if (App.cachedRun(fixed)) continue;
      await App.getRun(fixed);
      if (token !== trend.token) return; // newer results or settings: a newer schedule takes over
      renderTrend();
    }
  }

  /** Headline value of a card on one simulation run: chance of target+ (Swiss) or of all three goals (playoffs). */
  function cardValue(card, data) {
    const run = state.many.view === "avg" ? data.pooled : data.runs[state.many.view];
    if (card.picks) {
      if (!S.isPlayoffCardValid(card.picks)) return null;
      const hist = App.memo(data, `hist:${state.many.view}`, () => S.outcomeHistogram(run.codes, run.count));
      return S.playoffCardStats(card.picks, hist).all;
    }
    if (!S.isCardValid(card.slots)) return null;
    const dist = App.memo(data, `dist:${state.many.view}:${App.slotsKey(card.slots)}`, () => S.hitDistribution(run.codes, N, run.count, S.flattenCard(card.slots)));
    return S.cardStats(dist, run.count, state.target).pAtLeast;
  }

  function sparkline(values, view, color, labels) {
    const W = 132, H = 38, pad = 5, n = values.length;
    if (n < 2) return "";
    const known = values.filter((v) => v != null);
    const lo = Math.min(...known, 1), hi = Math.max(...known, 0);
    const span = Math.max(0.05, hi - lo);
    const x = (i) => pad + (i / (n - 1)) * (W - 2 * pad);
    const y = (v) => H - pad - ((v - lo) / span) * (H - 2 * pad);
    const pts = values.map((v, i) => (v == null ? null : [x(i), y(v)]));
    const path = pts.filter(Boolean).map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
    const dots = pts.map((p, i) => (p
      ? `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${i === view ? 4.2 : 2.6}" class="${i === view ? "cur" : ""}" style="fill:${color}"><title>${labels[i]}: ${pct(values[i])}</title></circle>`
      : `<circle cx="${x(i).toFixed(1)}" cy="${H / 2}" r="2.4" class="pending"><title>${t("trend.pending", { point: labels[i] })}</title></circle>`)).join("");
    return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t("trend.label")}"><polyline points="${path}" style="stroke:${color}"/>${dots}</svg>`;
  }

  function renderTrend() {
    const els = document.querySelectorAll("#cards .trend");
    if (!els.length || !state.many.data) return;
    const done = App.completeRounds(), view = App.viewingPoint();
    const labels = [...Array(done + 1).keys()].map((r) => App.timelinePointLabel(r));
    els.forEach((el) => {
      const c = +el.dataset.card, card = state.cards[c];
      if (!card || done < 1) { el.innerHTML = ""; return; }
      // Every point reads the same cached run as the headline would at that point, so the line only changes when results do.
      const values = labels.map((_, r) => {
        const data = r === view && state.replay == null ? state.many.data : App.cachedRun(S.resultsUpTo(state.results, r));
        return data ? cardValue(card, data) : null;
      });
      const pending = values.some((v) => v == null);
      el.innerHTML = sparkline(values, view, CARD_COLORS[c % CARD_COLORS.length], labels) +
        `<span class="spark-k">${esc(labels[0])} → ${esc(labels[labels.length - 1]).replace(/^./, (x) => x.toLowerCase())}${pending ? " · " + t("trend.simulating") : ""}</span>`;
    });
  }

  Object.assign(App, { scheduleTrend, renderTrend });
})();
