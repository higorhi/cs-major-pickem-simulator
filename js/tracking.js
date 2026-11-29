/* Pure comparison endpoints and first deciding rounds for tracking tickets. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./events.js"), require("./picks.js"), require("./playoffs.js"));
  } else {
    const S = root.MajorSim;
    Object.assign(S, factory(S, S, S));
  }
})(typeof self !== "undefined" ? self : this, function (events, picks, playoffs) {
  "use strict";

  const { resultsUpTo } = events, { pickStatus } = picks, { playoffPickStatus } = playoffs;
  const matchRound = (key) => Number(key.split(":")[0]);

  /** Comparison is tied to the selected point, not the previous paint. */
  function trackingEndpoints({ range, point, completed, replay, results }) {
    let endRound = point, baseRound = point > 0 ? point - 1 : null;
    let live = replay == null;
    const explicit = Array.isArray(range) && range.length === 2 && range[0] !== range[1]
      && range.every((r) => Number.isInteger(r) && r >= 0 && r <= completed);
    if (explicit) {
      baseRound = Math.min(...range);
      endRound = Math.max(...range);
      live = false;
    } else if (live) {
      endRound = completed;
      for (const key of results.keys()) endRound = Math.max(endRound, matchRound(key));
      // Live is an overall snapshot, including any results in a round still in progress.
      baseRound = null;
    }
    return {
      baseRound, endRound, live,
      baseline: baseRound == null ? null : resultsUpTo(results, baseRound),
      destination: live ? new Map(results) : resultsUpTo(results, endRound),
    };
  }

  /** One decision per pick, in the card's shape, from only the supplied real results. */
  function pickDecisions(card, fixed) {
    const groups = card.picks ? [card.picks] : card.slots;
    const decisions = groups.map((teams) => teams.map(() => ({ status: "open", round: null })));
    const byRound = new Map();
    for (const match of fixed) {
      const round = matchRound(match[0]);
      if (!byRound.has(round)) byRound.set(round, []);
      byRound.get(round).push(match);
    }
    const prefix = new Map(), wins = [], losses = [];
    for (const round of [...byRound.keys()].sort((a, b) => a - b)) {
      for (const [key, winner] of byRound.get(round)) {
        if (card.picks) prefix.set(key, winner);
        else {
          const [, a, b] = key.split(":").map(Number);
          const loser = winner === a ? b : a;
          wins[winner] = (wins[winner] ?? 0) + 1;
          losses[loser] = (losses[loser] ?? 0) + 1;
        }
      }
      const playoffStatuses = card.picks && playoffPickStatus(card.picks, prefix);
      groups.forEach((teams, slot) => teams.forEach((team, i) => {
        if (team < 0 || decisions[slot][i].round != null) return;
        const status = playoffStatuses ? playoffStatuses[i] : pickStatus(slot, wins[team] ?? 0, losses[team] ?? 0);
        if (status !== "open") decisions[slot][i] = { status, round };
      }));
    }
    return card.picks ? decisions[0] : decisions;
  }

  return { trackingEndpoints, pickDecisions };
});
