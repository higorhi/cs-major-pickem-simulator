/*
 * Model check for a finished stage: how well each model predicted the real matches. Pure logic.
 */
(function (root, factory) {
  const engine = typeof module === "object" && module.exports ? require("./engine.js") : root.MajorSim;
  const api = factory(engine);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MajorSim = Object.assign(root.MajorSim || {}, api);
})(typeof self !== "undefined" ? self : this, function (engine) {
  "use strict";

  /** True when both rating snapshots were taken no later than the stage's first day. */
  const snapshotIsPreStage = (view) =>
    !!view.startDate && !!view.ratingsAsOf.vrs && !!view.ratingsAsOf.hltv &&
    view.ratingsAsOf.vrs <= view.startDate && view.ratingsAsOf.hltv <= view.startDate;

  /** The stage's real matches in play order: [{ round, a, b, winner, bo }]. */
  function realMatches(view) {
    const trace = [];
    const flat = view.teams.map(() => view.teams.map(() => 0.5));
    engine.playSwiss(flat, () => 0.5, { trace, fixed: view.results, series: view.series });
    return trace.filter((t) => t.fixed).map(({ round, a, b, winner, bo }) => ({ round, a, b, winner, bo }));
  }

  /** Chance the model gave each real winner, as a series of the length actually played. */
  const winnerChances = (matches, prob) => matches.map(({ a, b, winner, bo }) =>
    engine.seriesProb(prob[winner][winner === a ? b : a], bo));

  /**
   * Scores a list of chances given to the actual winners.
   * logLoss = mean(-ln p), brier = mean((1 - p)^2), favouriteRate = share of matches the favourite won (ties count half).
   */
  function scoreChances(chances) {
    const n = chances.length;
    let ll = 0, brier = 0, fav = 0;
    for (const p of chances) {
      ll += -Math.log(Math.max(p, 1e-12));
      brier += (1 - p) ** 2;
      fav += p > 0.5 ? 1 : p === 0.5 ? 0.5 : 0;
    }
    return { n, logLoss: ll / n, brier: brier / n, favouriteRate: fav / n };
  }

  return { snapshotIsPreStage, realMatches, winnerChances, scoreChances };
});
