/*
 * Swiss engine for a 16-team CS2 Major stage.
 * Pure logic, no DOM. Works in the browser (window.MajorSim) and in Node (module.exports).
 *
 * Rules implemented (Valve Major supplemental rulebook):
 *  - 3 wins advance, 3 losses eliminate. Teams only meet opponents on the same W-L record.
 *  - Elimination / advancement matches are best-of-3, everything else is best-of-1.
 *  - Round 1: seed i vs seed i+8.
 *  - Ordering inside a record group: Buchholz (sum of opponents' wins minus losses), then initial seed.
 *  - Rounds 2-3: the highest seed plays the lowest seed available that is not a rematch.
 *  - Rounds 4-5: pick the top-most row of the priority table with no rematch.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MajorSim = Object.assign(root.MajorSim || {}, api);
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /** Finish codes, in display order. Index = code stored per simulated team. */
  const FINISHES = ["3–0", "3–1", "3–2", "2–3", "1–3", "0–3"];
  const QUALIFY_CODES = [0, 1, 2];

  // Valve's priority table for rounds 4-5 (positions inside a 6-team record group, 1 = best seed).
  const PRIORITY = [
    "16 25 34", "16 24 35", "15 26 34", "15 24 36", "14 26 35",
    "14 25 36", "16 23 45", "15 23 46", "13 26 45", "13 25 46",
    "14 23 56", "13 24 56", "12 36 45", "12 35 46", "12 34 56",
  ].map((row) => row.split(" ").map((pair) => [...pair].map((n) => Number(n) - 1)));

  // ---------------------------------------------------------------- randomness

  /** Fast, well-distributed seeded PRNG. */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Deterministic uniform draw for one specific match (seed, round, pair).
   * Used by the single-scenario view so that pinning one result does not reshuffle
   * the outcome of unrelated matches.
   */
  function hashUnit(seed, round, a, b) {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    let h = (seed ^ Math.imul(round + 1, 0x9e3779b1) ^ Math.imul(lo + 1, 0x85ebca6b) ^ Math.imul(hi + 1, 0xc2b2ae35)) >>> 0;
    h ^= h >>> 16; h = Math.imul(h, 0x7feb352d);
    h ^= h >>> 15; h = Math.imul(h, 0x846ca68b);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  // ------------------------------------------------------------------ pairing

  /** Highest seed vs lowest available non-rematch, with backtracking when that gets stuck. */
  function pairHighLow(group, opponents) {
    if (!group.length) return [];
    const [high, ...rest] = group;
    for (let i = rest.length - 1; i >= 0; i--) {
      if (opponents[high].includes(rest[i])) continue;
      const remaining = pairHighLow(rest.filter((_, j) => j !== i), opponents);
      if (remaining) return [[high, rest[i]], ...remaining];
    }
    return null;
  }

  function pairGroup(group, opponents, round) {
    if (round <= 3) {
      return pairHighLow(group, opponents) ??
        group.slice(0, group.length / 2).map((a, i) => [a, group.at(-1 - i)]); // unavoidable rematch
    }
    // Rounds 4-5: top-most priority row without rematches. If every row has one, take the row with the fewest.
    let best = null, bestRematches = Infinity;
    for (const row of PRIORITY) {
      const rematches = row.reduce((sum, [a, b]) => sum + Number(opponents[group[a]].includes(group[b])), 0);
      if (rematches < bestRematches) { best = row; bestRematches = rematches; }
      if (!rematches) break;
    }
    return best.map(([a, b]) => [group[a], group[b]]);
  }

  /** Bo1 win probability -> Bo3 series win probability, assuming independent maps with the same chance. */
  const seriesProb = (p) => p * p * (3 - 2 * p);

  // --------------------------------------------------------------- one bracket

  /**
   * Plays one full Swiss stage.
   * @param prob   prob[a][b] = chance a beats b in a single map / Bo1.
   * @param draw   draw(round, a, b, chance) -> number in [0,1); a wins when draw < chance.
   * @param opts   { trace: [] to receive every match, forced: Map(key -> winner) }
   * @returns      { wins, losses, finish } with finish codes from FINISHES.
   */
  function playSwiss(prob, draw, opts = {}) {
    const n = prob.length;
    const { trace = null, forced = null } = opts;
    const wins = new Int8Array(n);
    const losses = new Int8Array(n);
    const opponents = Array.from({ length: n }, () => []);
    let pairs = Array.from({ length: n / 2 }, (_, i) => [i, i + n / 2]);
    let round1 = 0; // bit i set when team i (seed i+1) beat team i+8 in round 1

    for (let round = 1; round <= 5; round++) {
      if (round > 1) {
        const buchholz = opponents.map((history) => history.reduce((sum, o) => sum + wins[o] - losses[o], 0));
        const groups = [[], [], []];
        for (let i = 0; i < n; i++) if (wins[i] < 3 && losses[i] < 3) groups[wins[i]].push(i);
        pairs = [];
        for (let w = 2; w >= 0; w--) {
          const group = groups[w];
          if (!group.length) continue;
          group.sort((a, b) => buchholz[b] - buchholz[a] || a - b);
          pairs.push(...pairGroup(group, opponents, round));
        }
      }
      for (let k = 0; k < pairs.length; k++) {
        const [a, b] = pairs[k];
        const bo3 = wins[a] === 2 || losses[a] === 2;
        const chance = bo3 ? seriesProb(prob[a][b]) : prob[a][b];
        const key = round + ":" + Math.min(a, b) + ":" + Math.max(a, b);
        let winner = draw(round, a, b, chance) < chance ? a : b;
        if (forced && forced.has(key)) winner = forced.get(key);
        if (trace) trace.push({ round, key, a, b, winner, chance, bo3, record: wins[a] + "–" + losses[a] });
        if (round === 1 && winner === a) round1 |= 1 << k;
        const loser = winner === a ? b : a;
        wins[winner]++;
        losses[loser]++;
        opponents[a].push(b);
        opponents[b].push(a);
      }
    }
    const finish = new Uint8Array(n);
    for (let i = 0; i < n; i++) finish[i] = wins[i] === 3 ? losses[i] : 5 - wins[i];
    return { wins, losses, finish, round1 };
  }

  // ---------------------------------------------------------- many brackets

  /**
   * Simulates `count` brackets, writing finish codes to `codes` (n bytes per bracket) starting at bracket `offset`.
   * Optionally records the round-1 result bitmask of every bracket in `round1Out` (see playSwiss).
   */
  function simulateBatch(prob, count, rng, codes, offset, round1Out = null) {
    const n = prob.length;
    const draw = () => rng();
    for (let s = 0; s < count; s++) {
      const { finish, round1 } = playSwiss(prob, draw);
      codes.set(finish, (offset + s) * n);
      if (round1Out) round1Out[offset + s] = round1;
    }
  }

  /** counts[team][code] from a flat codes array. */
  function tally(codes, n, total) {
    const counts = Array.from({ length: n }, () => new Array(6).fill(0));
    for (let s = 0; s < total; s++) {
      const base = s * n;
      for (let t = 0; t < n; t++) counts[t][codes[base + t]]++;
    }
    return counts;
  }

  /** One deterministic scenario (used by the bracket view). mode: "random" | "chalk". */
  function runScenario(prob, { seed = 1, forced = null, mode = "random" } = {}) {
    const trace = [];
    const draw = mode === "chalk"
      ? (round, a, b, chance) => (chance >= 0.5 ? 0 : 1)
      : (round, a, b) => hashUnit(seed, round, a, b);
    const result = playSwiss(prob, draw, { trace, forced });
    return { trace, ...result };
  }

  return { FINISHES, QUALIFY_CODES, PRIORITY, mulberry32, hashUnit, seriesProb, pairHighLow, pairGroup, playSwiss, simulateBatch, tally, runScenario };
});
