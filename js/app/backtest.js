/* Model check: for a finished stage, how well each VRS weight predicted what happened, from pre-stage ratings. */
(() => {
  "use strict";

  const App = window.App;
  const { S, N, $, esc, pct, t, th, fmtNum, fmtDate, SWEEP, state, teamChip, weightLabel } = App;
  const PRE_STAGE_COUNT = 20000;
  const bt = { key: null, data: null, pending: null };

  /** Real finish codes of a complete stage. */
  function realFinish() {
    const flat = state.teams.map(() => state.teams.map(() => 0.5));
    return S.playSwiss(flat, () => 0.5, { fixed: state.results, series: state.stage.series }).finish;
  }

  /** Pre-stage models: ratings only (manual adjustments are left out on purpose), current upsets level. */
  const preStageProbs = () => SWEEP.map((w) => S.buildModel(state.teams, { ...state.settings, vrsWeight: w }, state.teams.map(() => 0)).prob);

  async function runPreStage(key, probs) {
    const job = { key, stage: state.stage };
    bt.pending = job;
    const runs = [];
    for (const prob of probs) {
      const codes = new Uint8Array(PRE_STAGE_COUNT * N);
      const rng = S.mulberry32(state.many.seed);
      for (let done = 0; done < PRE_STAGE_COUNT; done += 5000) {
        S.simulateBatch(prob, 5000, rng, codes, done, { series: job.stage.series });
        await new Promise((r) => setTimeout(r));
        if (bt.pending !== job || state.stage !== job.stage || !App.modelReady()) {
          if (bt.pending === job) bt.pending = null;
          return;
        }
      }
      runs.push({ codes, counts: S.tally(codes, N, PRE_STAGE_COUNT) });
    }
    bt.pending = null;
    bt.key = key;
    bt.data = runs;
    renderBacktest();
  }

  function renderBacktest() {
    const panel = $("backtestPanel");
    const view = state.stage;
    if (!App.modelReady(view) || view.type !== "swiss" || S.stageStatus(view, state.results.size) !== "finished") {
      panel.hidden = true;
      bt.pending = null;
      return;
    }
    panel.hidden = false;
    $("backtestTitle").textContent = t("backtest.title", { stage: view.label });
    const body = $("backtestBody");
    const day = (iso) => (iso ? fmtDate(iso) : "?");
    if (!S.snapshotIsPreStage(view)) {
      body.innerHTML = `<p class="muted">${th("backtest.unavailable", { stage: view.label, vrs: day(view.ratingsAsOf.vrs), hltv: day(view.ratingsAsOf.hltv), start: day(view.startDate) })}</p>`;
      return;
    }

    const probs = preStageProbs();
    const matches = S.realMatches({ ...view, results: state.results });
    const scores = probs.map((prob) => S.scoreChances(S.winnerChances(matches, prob)));
    const best = {
      logLoss: Math.min(...scores.map((s) => s.logLoss)),
      brier: Math.min(...scores.map((s) => s.brier)),
      favouriteRate: Math.max(...scores.map((s) => s.favouriteRate)),
    };
    const cell = (s, k, txt) => `<td class="num ${Math.abs(s[k] - best[k]) < 1e-12 ? "best" : ""}">${txt}</td>`;
    const scoreTable = `<table class="data bt-scores"><thead><tr><th class="left">${t("backtest.model")}</th>
        <th title="${t("backtest.logLossTitle")}">${t("backtest.logLoss")}</th>
        <th title="${t("backtest.brierTitle")}">Brier</th>
        <th title="${t("backtest.favTitle")}">${t("backtest.fav")}</th></tr></thead><tbody>` +
      scores.map((s, k) => `<tr><th class="left" scope="row">${weightLabel(SWEEP[k])}</th>${cell(s, "logLoss", fmtNum(s.logLoss, 3))}${cell(s, "brier", fmtNum(s.brier, 3))}${cell(s, "favouriteRate", pct(s.favouriteRate, 0))}</tr>`).join("") +
      `</tbody></table>`;

    const key = JSON.stringify([state.event.id, view.id, view.series, state.teams.map(({ key, vrs, hltv }) => [key, vrs, hltv]), state.settings.vrsScale, state.settings.hltvScaleMode, state.settings.hltvScaleManual, state.many.seed]);
    let outcomes = `<p class="muted">${t("backtest.simulating")}</p>`, hindsight = "";
    if (bt.key === key && bt.data) {
      const finish = realFinish();
      const chance = (k, team) => bt.data[k].counts[team][finish[team]] / PRE_STAGE_COUNT;
      const surprises = state.teams.map((_, team) => ({ team, ps: SWEEP.map((_, k) => chance(k, team)) }))
        .map((x) => ({ ...x, avg: x.ps.reduce((a, b) => a + b, 0) / x.ps.length }))
        .sort((a, b) => a.avg - b.avg).slice(0, 5);
      outcomes = `<table class="data bt-surprises"><thead><tr><th class="left">${t("backtest.surprises")}</th><th>${t("backtest.finished")}</th>${SWEEP.map((w) => `<th>${w * 100}%</th>`).join("")}</tr></thead><tbody>` +
        surprises.map(({ team, ps }) => `<tr><td class="left">${teamChip(team)}</td><td class="num">${S.FINISHES[finish[team]]}</td>${ps.map((p) => `<td class="num">${pct(p, p < 0.1 ? 1 : 0)}</td>`).join("")}</tr>`).join("") +
        `</tbody></table><p class="note">${t("backtest.surprisesNote")}</p>`;
      const cards = state.cards.filter((c) => S.isCardValid(c.slots));
      if (cards.length) {
        hindsight = `<table class="data bt-cards"><thead><tr><th class="left">${t("backtest.card")}</th><th>${t("backtest.actual")}</th>${SWEEP.map((w) => `<th>${t("backtest.atWeight", { n: state.target, w: w * 100 })}</th>`).join("")}</tr></thead><tbody>` +
          cards.map((c) => {
            const picks = S.flattenCard(c.slots);
            const hits = S.hitsFor(finish, picks);
            const ps = bt.data.map((run) => S.cardStats(S.hitDistribution(run.codes, N, PRE_STAGE_COUNT, picks), PRE_STAGE_COUNT, state.target).pAtLeast);
            return `<tr><th class="left" scope="row">${esc(c.name)}</th><td class="num ${hits >= state.target ? "best" : ""}">${hits}/10</td>${ps.map((p) => `<td class="num">${pct(p)}</td>`).join("")}</tr>`;
          }).join("") + `</tbody></table>`;
      }
    } else if (bt.pending?.key !== key || bt.pending.stage !== view) {
      runPreStage(key, probs);
    }

    body.innerHTML = `<div class="bt-grid"><div>${scoreTable}</div><div>${outcomes}</div></div>${hindsight ? `<div class="table-wrap">${hindsight}</div>` : ""}
      <p class="note warn-note">${th("backtest.footnote", { n: matches.length, vrs: day(view.ratingsAsOf.vrs), hltv: day(view.ratingsAsOf.hltv) })}</p>`;
  }

  Object.assign(App, { renderBacktest });
})();
