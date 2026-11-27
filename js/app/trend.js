/* Chance over time: each card’s headline chance at every reached timeline point, computed in the background. */
(() => {
  "use strict";

  const App = window.App;
  const { S, N, pct, esc, state, CARD_COLORS } = App;
  const TREND_COUNT = 20000;
  const trend = { stageKey: null, points: new Map(), keys: new Map(), token: 0 };

  const settingsKey = () => JSON.stringify([state.event.id, state.stage.id, state.settings.vrsScale, state.settings.hltvScaleMode,
    state.settings.hltvScaleManual, state.adjusts, state.many.seed]);

  /** Queues one background run per reached point that is missing or out of date; cancels any queue in flight. */
  async function scheduleTrend() {
    if (!state.stage || !App.simulatable(state.stage)) return;
    const token = ++trend.token;
    const skey = settingsKey(), done = App.completeRounds();
    if (trend.stageKey !== state.event.id + ":" + state.stage.id) { trend.points.clear(); trend.keys.clear(); trend.stageKey = state.event.id + ":" + state.stage.id; }
    const todo = S.planTrend(trend.keys, skey, state.results, done);
    for (const r of [...trend.points.keys()]) if (r > done) { trend.points.delete(r); trend.keys.delete(r); }
    renderTrend();
    for (const r of todo) {
      const key = S.trendPointKey(skey, state.results, r);
      const data = r === 0 ? await App.lockData() : await App.simulateSweep({
        fixed: S.resultsUpTo(state.results, r), count: TREND_COUNT, seed: state.many.seed, isStale: () => token !== trend.token,
      });
      if (token !== trend.token || !data) return; // superseded by newer results or settings
      trend.points.set(r, data);
      trend.keys.set(r, key);
      renderTrend();
    }
  }

  /** Headline value of a card on one simulation run: chance of target+ (Swiss) or of all three goals (playoffs). */
  function cardValue(card, data, tag) {
    const run = state.many.view === "avg" ? data.pooled : data.runs[state.many.view];
    if (card.picks) {
      if (!S.isPlayoffCardValid(card.picks)) return null;
      const hist = App.memo(data, `hist:${tag}:${state.many.view}`, () => S.outcomeHistogram(run.codes, run.count));
      return S.playoffCardStats(card.picks, hist).all;
    }
    if (!S.isCardValid(card.slots)) return null;
    const dist = App.memo(data, `dist:${tag}:${state.many.view}:${App.slotsKey(card.slots)}`, () => S.hitDistribution(run.codes, N, run.count, S.flattenCard(card.slots)));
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
      : `<circle cx="${x(i).toFixed(1)}" cy="${H / 2}" r="2.4" class="pending"><title>${labels[i]}: simulating…</title></circle>`)).join("");
    return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Chance over time"><polyline points="${path}" style="stroke:${color}"/>${dots}</svg>`;
  }

  function renderTrend() {
    const els = document.querySelectorAll("#cards .trend");
    if (!els.length || !state.many.data) return;
    const done = App.completeRounds(), view = App.viewingPoint();
    const labels = [...Array(done + 1).keys()].map((r) => App.timelinePointLabel(r));
    els.forEach((el) => {
      const c = +el.dataset.card, card = state.cards[c];
      if (!card || done < 1) { el.innerHTML = ""; return; }
      const values = labels.map((_, r) => {
        if (r === view && state.many.data) return cardValue(card, state.many.data, "view"); // same number as the headline
        const data = trend.points.get(r);
        return data ? cardValue(card, data, "trend" + r) : null;
      });
      const pending = values.some((v) => v == null);
      el.innerHTML = sparkline(values, view, CARD_COLORS[c % CARD_COLORS.length], labels) +
        `<span class="spark-k">${esc(labels[0])} → ${esc(labels[labels.length - 1]).replace(/^./, (x) => x.toLowerCase())}${pending ? " · simulating…" : ""}</span>`;
    });
  }

  Object.assign(App, { scheduleTrend, renderTrend });
})();
