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

  function swissConsensus(cards) {
    const categories = SLOT_SIZES.map(() => new Map());
    let total = 0;
    cards.forEach(({ slots }, card) => {
      if (!isCardValid(slots)) return;
      total++;
      slots.forEach((teams, slot) => teams.forEach((team) => {
        const bucket = categories[slot];
        if (!bucket.has(team)) bucket.set(team, []);
        bucket.get(team).push(card);
      }));
    });
    return { total, categories };
  }

  function splitPick(categories, compareTeams) {
    const teams = new Set(categories.flatMap((bucket) => [...bucket.keys()]));
    const splits = [...teams].map((team) => {
      const counts = categories.map((bucket) => bucket.get(team)?.length ?? 0);
      const second = [...counts].sort((a, b) => b - a)[1];
      return { team, counts, second, total: counts.reduce((sum, count) => sum + count, 0) };
    }).filter(({ second }) => second > 0);
    splits.sort((a, b) => b.second - a.second || b.total - a.total || compareTeams(a.team, b.team));
    return splits[0] ?? null;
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

  /**
   * Status of one pick given the team's real record so far: "correct", "wrong" or "open".
   * slot 0 = 3–0, slot 1 = advance with 3–1 / 3–2, slot 2 = 0–3.
   */
  function pickStatus(slot, wins, losses) {
    if (slot === 0) return losses > 0 ? "wrong" : wins === 3 ? "correct" : "open";
    if (slot === 2) return wins > 0 ? "wrong" : losses === 3 ? "correct" : "open";
    if (losses === 3 || (wins === 3 && losses === 0)) return "wrong";
    return wins === 3 ? "correct" : "open";
  }

  /** Counts of correct / wrong / open picks on a card, from real records (arrays indexed by team). */
  function cardProgress(slots, wins, losses) {
    const out = { correct: 0, wrong: 0, open: 0 };
    slots.forEach((teams, slot) => teams.forEach((t) => { if (t >= 0) out[pickStatus(slot, wins[t], losses[t])]++; }));
    return out;
  }

  /** A card is busted once even every open pick coming right cannot reach the target (from cardProgress). */
  const isCardBusted = (progress, target) => progress.correct + progress.open < target;

  /** Correct picks in every simulated bracket (one byte per bracket). */
  function bracketHits(codes, n, total, picks) {
    const out = new Uint8Array(total);
    const teams = picks.map((p) => p[0]);
    const tables = picks.map((p) => SLOT_HIT[p[1]]);
    for (let s = 0; s < total; s++) {
      const base = s * n;
      let hits = 0;
      for (let k = 0; k < teams.length; k++) hits += tables[k][codes[base + teams[k]]];
      out[s] = hits;
    }
    return out;
  }

  /**
   * Paired difference between two cards scored on the same brackets.
   * With a threshold it compares P(hits >= threshold); without one it compares expected hits.
   * Returns { diff, se } where se is the Monte Carlo standard error of diff.
   */
  function pairedLead(hitsA, hitsB, threshold = null) {
    const total = hitsA.length;
    let sum = 0, sq = 0;
    for (let s = 0; s < total; s++) {
      const d = threshold === null ? hitsA[s] - hitsB[s] : (hitsA[s] >= threshold) - (hitsB[s] >= threshold);
      sum += d; sq += d * d;
    }
    const diff = sum / total;
    return { diff, se: Math.sqrt(Math.max(0, sq / total - diff * diff) / total) };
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
   * Searches for the card with the highest P(correct >= threshold) on the simulated brackets.
   *
   * Every candidate is scored on the SAME brackets, so correlations between teams are fully captured
   * (e.g. a favourite that stumbles early costs a 3–0 pick but earns an "advance" pick).
   * Primary objective: P(correct >= threshold). Ties are broken by expected correct picks.
   * Neighbourhood: replace a pick with an unused team, or swap two picks across slots.
   * Search: hill-climb from each start card, then a few seeded random perturbations of the best card.
   * Candidate scoring is incremental (only the changed picks are re-read), so it handles 100k+ brackets.
   */
  function optimizeCard(codes, n, total, startSlots, threshold, maxSims = 200000, extraStarts = [], restarts = 8) {
    const sims = Math.min(total, maxSims);
    // H[team][slot][sim] = 1 when that team finishes in that slot's hit set; tot = column sums
    const H = Array.from({ length: n }, () => SLOT_HIT.map(() => new Uint8Array(sims)));
    const tot = Array.from({ length: n }, () => [0, 0, 0]);
    for (let s = 0; s < sims; s++) {
      const base = s * n;
      for (let t = 0; t < n; t++) {
        const code = codes[base + t];
        for (let k = 0; k < 3; k++) if (SLOT_HIT[k][code]) { H[t][k][s] = 1; tot[t][k]++; }
      }
    }
    const hitsOf = (picks) => {
      const base = new Uint8Array(sims);
      for (const [t, k] of picks) { const h = H[t][k]; for (let s = 0; s < sims; s++) base[s] += h[s]; }
      return base;
    };
    const countAtLeast = (base) => { let c = 0; for (let s = 0; s < sims; s++) if (base[s] >= threshold) c++; return c; };
    const expectedOf = (picks) => picks.reduce((sum, [t, k]) => sum + tot[t][k], 0);
    const better = (c1, e1, c2, e2) => c1 > c2 || (c1 === c2 && e1 > e2);

    function climb(picks) {
      let base = hitsOf(picks), best = countAtLeast(base), bestExp = expectedOf(picks);
      for (let pass = 0; pass < 60; pass++) {
        let move = null, mc = best, me = bestExp;
        const used = new Set(picks.map((p) => p[0]));
        for (let i = 0; i < picks.length; i++) {
          const [a, ka] = picks[i], Ha = H[a][ka];
          for (let t = 0; t < n; t++) {                       // replace pick i by an unused team
            if (used.has(t)) continue;
            const Ht = H[t][ka];
            let c = 0;
            for (let s = 0; s < sims; s++) if (base[s] - Ha[s] + Ht[s] >= threshold) c++;
            const e = bestExp - tot[a][ka] + tot[t][ka];
            if (better(c, e, mc, me)) { mc = c; me = e; move = { type: "replace", i, t }; }
          }
          for (let j = i + 1; j < picks.length; j++) {         // swap two picks that sit in different slots
            const [b, kb] = picks[j];
            if (ka === kb) continue;
            const Hb = H[b][kb], Hab = H[a][kb], Hba = H[b][ka];
            let c = 0;
            for (let s = 0; s < sims; s++) if (base[s] - Ha[s] - Hb[s] + Hab[s] + Hba[s] >= threshold) c++;
            const e = bestExp - tot[a][ka] - tot[b][kb] + tot[a][kb] + tot[b][ka];
            if (better(c, e, mc, me)) { mc = c; me = e; move = { type: "swap", i, j }; }
          }
        }
        if (!move) break;
        if (move.type === "replace") picks = picks.map((p, k) => (k === move.i ? [move.t, p[1]] : p));
        else picks = picks.map((p, k) => (k === move.i ? [picks[move.j][0], p[1]] : k === move.j ? [picks[move.i][0], p[1]] : p));
        base = hitsOf(picks); best = mc; bestExp = me;
      }
      return { picks, count: best, exp: bestExp };
    }

    let incumbent = null;
    const consider = (result) => { if (!incumbent || better(result.count, result.exp, incumbent.count, incumbent.exp)) incumbent = result; };
    [startSlots, ...extraStarts].forEach((st) => consider(climb(flattenCard(st))));
    // Seeded perturbations: shuffle a few picks of the incumbent, then climb again (escapes local optima).
    let seed = 12345;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    for (let r = 0; r < restarts; r++) {
      const picks = incumbent.picks.map((p) => [...p]);
      const used = new Set(picks.map((p) => p[0]));
      const free = [...Array(n).keys()].filter((t) => !used.has(t));
      for (let m = 0; m < 3; m++) {
        const i = Math.floor(rnd() * picks.length);
        if (rnd() < 0.5 && free.length) { const f = Math.floor(rnd() * free.length); [picks[i][0], free[f]] = [free[f], picks[i][0]]; }
        else { const j = Math.floor(rnd() * picks.length); const tmp = picks[i][0]; picks[i][0] = picks[j][0]; picks[j][0] = tmp; }
      }
      consider(climb(picks));
    }
    const slots = [[], [], []];
    incumbent.picks.forEach(([t, k]) => slots[k].push(t));
    return slots;
  }

  return {
    SLOT_SIZES, SLOT_LABELS, SLOT_HIT, TOTAL_PICKS,
    flattenCard, isCardValid, swissConsensus, splitPick, pickStatus, cardProgress, isCardBusted, hitsFor, hitDistribution, bracketHits, pairedLead, cardStats,
    slotProbabilities, bestExpectedCard, optimizeCard,
  };
});
