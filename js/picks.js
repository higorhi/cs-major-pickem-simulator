/*
 * Pick'Em scoring and card optimisation. Pure logic.
 *
 * A card has 3 slot groups: slot 0 = "3–0" (2 picks), slot 1 = "advance as 3–1 / 3–2" (6 picks),
 * slot 2 = "0–3" (2 picks). A pick is [teamIndex, slot]. A pick is correct when the team's finish code
 * (see engine FINISHES) is in the slot's hit table.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MajorSim = Object.assign(root.MajorSim || {}, api);
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const SLOT_SIZES = [2, 6, 2];
  const SLOT_LABELS = ["3–0", "3–1 or 3–2", "0–3"];
  const TOTAL_PICKS = 10;
  /** SLOT_HIT[slot][finishCode] */
  const SLOT_HIT = [
    [1, 0, 0, 0, 0, 0],
    [0, 1, 1, 0, 0, 0],
    [0, 0, 0, 0, 0, 1],
  ];

  /** Flattens card slots ([[t,t],[t×6],[t,t]]) into [[team, slot], ...]. */
  const flattenCard = (slots) => slots.flatMap((teams, slot) => teams.map((team) => [team, slot]));

  /** True when the card has 10 distinct, chosen teams. */
  function isCardValid(slots) {
    const teams = slots.flat();
    return teams.length === TOTAL_PICKS && !teams.includes(-1) && new Set(teams).size === TOTAL_PICKS;
  }

  /** Number of correct picks for one bracket's finish codes (Uint8Array, one per team). */
  const hitsFor = (finish, picks) => picks.reduce((sum, [t, slot]) => sum + SLOT_HIT[slot][finish[t]], 0);

  /** Histogram of correct picks (index 0..10) over all simulated brackets. */
  function hitDistribution(codes, n, total, picks) {
    const dist = new Array(TOTAL_PICKS + 1).fill(0);
    const m = picks.length;
    const teams = picks.map((p) => p[0]);
    const tables = picks.map((p) => SLOT_HIT[p[1]]);
    for (let s = 0; s < total; s++) {
      const base = s * n;
      let hits = 0;
      for (let k = 0; k < m; k++) hits += tables[k][codes[base + teams[k]]];
      dist[hits]++;
    }
    return dist;
  }

  function cardStats(dist, total, threshold) {
    let atLeast = 0, expected = 0;
    dist.forEach((count, hits) => { expected += hits * count; if (hits >= threshold) atLeast += count; });
    return { pAtLeast: atLeast / total, expected: expected / total };
  }

  /** P[t] = [P(3–0), P(3–1 or 3–2), P(0–3)] from counts[t][code]. */
  function slotProbabilities(counts, total) {
    return counts.map((c) => [c[0] / total, (c[1] + c[2]) / total, c[5] / total]);
  }

  /** Exact assignment maximising the expected number of correct picks (DP over teams). */
  function bestExpectedCard(P) {
    const n = P.length;
    const [A, B, C] = SLOT_SIZES;
    const idx = (a, b, c) => (a * (B + 1) + b) * (C + 1) + c;
    const size = (A + 1) * (B + 1) * (C + 1);
    const dp = Array.from({ length: n + 1 }, () => new Float64Array(size).fill(-Infinity));
    const choice = Array.from({ length: n + 1 }, () => new Int8Array(size).fill(-1));
    dp[0][idx(0, 0, 0)] = 0;
    for (let t = 0; t < n; t++) {
      for (let a = 0; a <= A; a++) for (let b = 0; b <= B; b++) for (let c = 0; c <= C; c++) {
        const cur = dp[t][idx(a, b, c)];
        if (cur === -Infinity) continue;
        const moves = [[3, a, b, c, 0], [0, a + 1, b, c, P[t][0]], [1, a, b + 1, c, P[t][1]], [2, a, b, c + 1, P[t][2]]];
        for (const [kind, na, nb, nc, gain] of moves) {
          if (na > A || nb > B || nc > C) continue;
          const next = idx(na, nb, nc);
          if (cur + gain > dp[t + 1][next]) { dp[t + 1][next] = cur + gain; choice[t + 1][next] = kind; }
        }
      }
    }
    const slots = [[], [], []];
    let a = A, b = B, c = C;
    for (let t = n; t > 0; t--) {
      const kind = choice[t][idx(a, b, c)];
      if (kind === 0) { slots[0].push(t - 1); a--; }
      else if (kind === 1) { slots[1].push(t - 1); b--; }
      else if (kind === 2) { slots[2].push(t - 1); c--; }
    }
    return slots.map((s) => s.reverse());
  }

  /**
   * Hill-climbs a card to maximise P(correct >= threshold) on the simulated brackets.
   * Neighbourhood: swap two picks across slots, or replace a pick with an unused team.
   * Uses at most `maxSims` brackets for speed. Returns slots ([[t,t],[t×6],[t,t]]).
   */
  function optimizeCard(codes, n, total, startSlots, threshold, maxSims = 20000) {
    const sims = Math.min(total, maxSims);
    const score = (picks) => {
      const teams = picks.map((p) => p[0]);
      const tables = picks.map((p) => SLOT_HIT[p[1]]);
      let ok = 0;
      for (let s = 0; s < sims; s++) {
        const base = s * n;
        let hits = 0;
        for (let k = 0; k < teams.length; k++) hits += tables[k][codes[base + teams[k]]];
        if (hits >= threshold) ok++;
      }
      return ok;
    };
    let picks = flattenCard(startSlots);
    let best = score(picks);
    for (let pass = 0; pass < 40; pass++) {
      let improved = null, improvedScore = best;
      const used = new Set(picks.map((p) => p[0]));
      for (let i = 0; i < picks.length; i++) {
        for (let t = 0; t < n; t++) {          // replace pick i by an unused team
          if (used.has(t)) continue;
          const cand = picks.map((p, k) => (k === i ? [t, p[1]] : p));
          const sc = score(cand);
          if (sc > improvedScore) { improvedScore = sc; improved = cand; }
        }
        for (let j = i + 1; j < picks.length; j++) { // swap teams between two different slots
          if (picks[i][1] === picks[j][1]) continue;
          const cand = picks.map((p, k) => (k === i ? [picks[j][0], p[1]] : k === j ? [picks[i][0], p[1]] : p));
          const sc = score(cand);
          if (sc > improvedScore) { improvedScore = sc; improved = cand; }
        }
      }
      if (!improved) break;
      picks = improved; best = improvedScore;
    }
    const slots = [[], [], []];
    picks.forEach(([t, slot]) => slots[slot].push(t));
    return slots;
  }

  return {
    SLOT_SIZES, SLOT_LABELS, SLOT_HIT, TOTAL_PICKS,
    flattenCard, isCardValid, hitsFor, hitDistribution, cardStats,
    slotProbabilities, bestExpectedCard, optimizeCard,
  };
});
