/* Model check: for a finished stage, how well each VRS weight predicted what happened, from pre-stage ratings. */
(() => {
  "use strict";

  const App = window.App;
  const { S, N, $, esc, pct, SWEEP, state, teamChip, weightLabel, simulatable } = App;
  const PRE_STAGE_COUNT = 20000;
  const bt = { key: null, data: null, token: 0 };

  /** Real finish codes of a complete stage. */
  function realFinish() {
    const flat = state.teams.map(() => state.teams.map(() => 0.5));
    return S.playSwiss(flat, () => 0.5, { fixed: state.results, series: state.stage.series }).finish;
  }

  /** Pre-stage models: ratings only (manual adjustments are left out on purpose), current upsets level. */
  const preStageProbs = () => SWEEP.map((w) => S.buildModel(state.teams, { ...state.settings, vrsWeight: w }, state.teams.map(() => 0)).prob);

  async function runPreStage(key, probs) {
    const token = ++bt.token;
    const runs = [];
    for (const prob of probs) {
      const codes = new Uint8Array(PRE_STAGE_COUNT * N);
      const rng = S.mulberry32(state.many.seed);
      for (let done = 0; done < PRE_STAGE_COUNT; done += 5000) {
        S.simulateBatch(prob, 5000, rng, codes, done, { series: state.stage.series });
        await new Promise((r) => setTimeout(r));
        if (token !== bt.token) return;
      }
      runs.push({ codes, counts: S.tally(codes, N, PRE_STAGE_COUNT) });
    }
    bt.key = key;
    bt.data = runs;
    renderBacktest();
  }

  function renderBacktest() {
    const panel = $("backtestPanel");
    const view = state.stage;
    if (!view || view.type !== "swiss" || !simulatable(view) || S.stageStatus(view, state.results.size) !== "finished") { panel.hidden = true; return; }
    panel.hidden = false;
    $("backtestTitle").textContent = `Model check: which ranking called ${view.label} best?`;
    const body = $("backtestBody");
    if (!S.snapshotIsPreStage(view)) {
      body.innerHTML = `<p class="muted">Unavailable: the rating snapshots for ${esc(view.label)} (VRS ${esc(view.ratingsAsOf.vrs || "?")}, HLTV ${esc(view.ratingsAsOf.hltv || "?")}) are dated after the stage started on ${esc(view.startDate || "?")}, so they already include its results.</p>`;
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
    const scoreTable = `<table class="data bt-scores"><thead><tr><th class="left">Model</th>
        <th title="Average −ln(chance given to the winner). Lower is better.">Log loss</th>
        <th title="Average (1 − chance given to the winner)². Lower is better.">Brier</th>
        <th title="Share of matches the model’s favourite won">Favourite won</th></tr></thead><tbody>` +
      scores.map((s, k) => `<tr><th class="left" scope="row">${weightLabel(SWEEP[k])}</th>${cell(s, "logLoss", s.logLoss.toFixed(3))}${cell(s, "brier", s.brier.toFixed(3))}${cell(s, "favouriteRate", pct(s.favouriteRate, 0))}</tr>`).join("") +
      `</tbody></table>`;

    const key = JSON.stringify([state.event.id, view.id, state.settings.vrsScale, state.settings.hltvScaleMode, state.settings.hltvScaleManual, state.many.seed]);
    let outcomes = `<p class="muted">Simulating the stage from scratch at each weight…</p>`, hindsight = "";
    if (bt.key === key && bt.data) {
      const finish = realFinish();
      const chance = (k, t) => bt.data[k].counts[t][finish[t]] / PRE_STAGE_COUNT;
      const surprises = state.teams.map((_, t) => ({ t, ps: SWEEP.map((_, k) => chance(k, t)) }))
        .map((x) => ({ ...x, avg: x.ps.reduce((a, b) => a + b, 0) / x.ps.length }))
        .sort((a, b) => a.avg - b.avg).slice(0, 5);
      outcomes = `<table class="data bt-surprises"><thead><tr><th class="left">Biggest surprises</th><th>Finished</th>${SWEEP.map((w) => `<th>${w * 100}%</th>`).join("")}</tr></thead><tbody>` +
        surprises.map(({ t, ps }) => `<tr><td class="left">${teamChip(t)}</td><td class="num">${S.FINISHES[finish[t]]}</td>${ps.map((p) => `<td class="num">${pct(p, p < 0.1 ? 1 : 0)}</td>`).join("")}</tr>`).join("") +
        `</tbody></table><p class="note">Chance each model gave the team’s actual record before the stage (column = VRS weight).</p>`;
      const cards = state.cards.filter((c) => S.isCardValid(c.slots));
      if (cards.length) {
        hindsight = `<table class="data bt-cards"><thead><tr><th class="left">Card (as saved now)</th><th>Actual</th>${SWEEP.map((w) => `<th>${state.target}+ at ${w * 100}%</th>`).join("")}</tr></thead><tbody>` +
          cards.map((c) => {
            const picks = S.flattenCard(c.slots);
            const hits = S.hitsFor(finish, picks);
            const ps = bt.data.map((run) => S.cardStats(S.hitDistribution(run.codes, N, PRE_STAGE_COUNT, picks), PRE_STAGE_COUNT, state.target).pAtLeast);
            return `<tr><th class="left" scope="row">${esc(c.name)}</th><td class="num ${hits >= state.target ? "best" : ""}">${hits}/10</td>${ps.map((p) => `<td class="num">${pct(p)}</td>`).join("")}</tr>`;
          }).join("") + `</tbody></table>`;
      }
    } else if (bt.key !== key) {
      bt.key = null;
      runPreStage(key, probs);
    }

    body.innerHTML = `<div class="bt-grid"><div>${scoreTable}</div><div>${outcomes}</div></div>${hindsight}
      <p class="note warn-note">${matches.length} matches scored with pre-stage ratings (VRS ${esc(view.ratingsAsOf.vrs)}, HLTV ${esc(view.ratingsAsOf.hltv)}) and the current Upsets level; manual adjustments are left out. One stage is far too few matches to conclude which ranking is better: differences this small may be noise.</p>`;
  }

  Object.assign(App, { renderBacktest });
})();
