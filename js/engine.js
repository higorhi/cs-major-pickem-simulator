/*
 * Swiss engine for a 16-team CS2 Major stage.
 * Pure logic, no DOM. Works in the browser (window.MajorSim) and in Node (module.exports).
 *
 * Rules implemented (Valve Major supplemental rulebook):
 *  - 3 wins advance, 3 losses eliminate. Teams only meet opponents on the same W-L record.
 *  - Series length follows the stage's rule (SERIES_RULES): by default elimination / advancement matches
 *    are best-of-3 and everything else best-of-1; some stages play every match best-of-3.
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

  /** Map win probability -> best-of-n series win probability, assuming independent maps with the same chance. */
  function seriesProb(p, n = 3) {
    if (n <= 1) return p;
    const need = (n + 1) / 2, q = 1 - p;
    let total = 0, ways = 1; // ways = C(need - 1 + k, k)
    for (let k = 0; k < need; k++) {
      total += ways * Math.pow(p, need) * Math.pow(q, k);
      ways = (ways * (need + k)) / (k + 1);
    }
    return total;
  }

  /** Series length for a match between teams on record wins-losses, per stage rule. */
  const SERIES_RULES = {
    "deciders-bo3": (wins, losses) => (wins === 2 || losses === 2 ? 3 : 1),
    "all-bo3": () => 3,
  };

  // --------------------------------------------------------------- one bracket

  /** Identifies a match by round and the two team indices (order-independent). */
  const matchKey = (round, a, b) => round + ":" + Math.min(a, b) + ":" + Math.max(a, b);

  function swissRoundPairs(round, wins, losses, opponents) {
    const n = wins.length;
    if (round === 1) return Array.from({ length: n / 2 }, (_, i) => [i, i + n / 2]);
    const buchholz = opponents.map((history) => history.reduce((sum, o) => sum + wins[o] - losses[o], 0));
    const groups = [[], [], []];
    for (let i = 0; i < n; i++) if (wins[i] < 3 && losses[i] < 3) groups[wins[i]].push(i);
    const pairs = [];
    for (let w = 2; w >= 0; w--) {
      const group = groups[w];
      if (!group.length) continue;
      group.sort((a, b) => buchholz[b] - buchholz[a] || a - b);
      pairs.push(...pairGroup(group, opponents, round));
    }
    return pairs;
  }

  /** Apply a Swiss result, or undo the most recently applied result for these teams. */
  function recordSwissMatch(wins, losses, opponents, a, b, winner, delta = 1) {
    wins[winner] += delta;
    losses[winner === a ? b : a] += delta;
    if (delta === 1) {
      opponents[a].push(b);
      opponents[b].push(a);
    } else {
      opponents[a].pop();
      opponents[b].pop();
    }
  }

  function swissFinish(wins, losses) {
    const finish = new Uint8Array(wins.length);
    for (let i = 0; i < wins.length; i++) finish[i] = wins[i] === 3 ? losses[i] : 5 - wins[i];
    return finish;
  }

  /**
   * Plays one full Swiss stage.
   * @param prob   prob[a][b] = chance a beats b in a single map / Bo1.
   * @param draw   draw(round, a, b, chance) -> number in [0,1); a wins when draw < chance.
   * @param opts   { trace: [] to receive every match,
   *                 fixed: Map(key -> winner) real results, applied first,
   *                 forced: Map(key -> winner) what-if pins,
   *                 series: key of SERIES_RULES (default "deciders-bo3") }
   *               key = "round:lowIndex:highIndex" (see matchKey).
   * @returns      { wins, losses, finish } with finish codes from FINISHES.
   */
  function playSwiss(prob, draw, opts = {}) {
    const n = prob.length;
    const { trace = null, forced = null, fixed = null, series = "deciders-bo3" } = opts;
    const bestOf = SERIES_RULES[series];
    if (!bestOf) throw new Error("Unknown series rule: " + series);
    const wins = new Int8Array(n);
    const losses = new Int8Array(n);
    const opponents = Array.from({ length: n }, () => []);

    for (let round = 1; round <= 5; round++) {
      for (const [a, b] of swissRoundPairs(round, wins, losses, opponents)) {
        const bo = bestOf(wins[a], losses[a]);
        const chance = seriesProb(prob[a][b], bo);
        const key = matchKey(round, a, b);
        let winner = draw(round, a, b, chance) < chance ? a : b;
        const isFixed = !!fixed && fixed.has(key);
        if (isFixed) winner = fixed.get(key);
        else if (forced && forced.has(key)) winner = forced.get(key);
        if (trace) trace.push({ round, key, a, b, winner, chance, bo, bo3: bo > 1, fixed: isFixed, record: wins[a] + "–" + losses[a] });
        recordSwissMatch(wins, losses, opponents, a, b, winner);
      }
    }
    return { wins, losses, finish: swissFinish(wins, losses) };
  }

  /**
   * Traces every match through the first unresolved round (openRound, or 6 when complete).
   * Only fixed results and pins on revealed fixtures count; wins/losses include any selections in openRound.
   * Unselected matches have a null winner, and finish is null until every match is decided.
   */
  function runPartialScenario(prob, { fixed = null, forced = null, series = "deciders-bo3" } = {}) {
    const bestOf = SERIES_RULES[series];
    if (!bestOf) throw new Error("Unknown series rule: " + series);
    const n = prob.length;
    const wins = new Int8Array(n), losses = new Int8Array(n);
    const opponents = Array.from({ length: n }, () => []);
    const trace = [];
    for (let round = 1; round <= 5; round++) {
      let unresolved = false;
      for (const [a, b] of swissRoundPairs(round, wins, losses, opponents)) {
        const bo = bestOf(wins[a], losses[a]);
        const chance = seriesProb(prob[a][b], bo);
        const key = matchKey(round, a, b);
        const isFixed = !!fixed && fixed.has(key);
        const winner = isFixed ? fixed.get(key) : forced?.get(key) ?? null;
        trace.push({ round, key, a, b, winner, chance, bo, bo3: bo > 1, fixed: isFixed, record: wins[a] + "–" + losses[a] });
        if (winner === null) {
          unresolved = true;
          continue;
        }
        recordSwissMatch(wins, losses, opponents, a, b, winner);
      }
      if (unresolved) return { trace, wins, losses, finish: null, openRound: round };
    }
    return { trace, wins, losses, finish: swissFinish(wins, losses), openRound: 6 };
  }

  /**
   * Keeps only the real results whose pairing is settled. Pairings of a round are only known once every earlier
   * round is fully decided, so results in later rounds, or on matches that are no longer paired, are dropped.
   * @returns { kept: Map, removed: number, openRound } where openRound is the first round not fully decided
   *          (6 when the stage is complete). Matches of rounds <= openRound have known pairings.
   */
  function settleFixed(prob, fixed, series = "deciders-bo3") {
    const trace = [];
    playSwiss(prob, (round, a, b, chance) => (chance >= 0.5 ? 0 : 1), { trace, fixed, series });
    const kept = new Map();
    let openRound = 1;
    for (let round = 1; round <= 5 && round === openRound; round++) {
      const matches = trace.filter((t) => t.round === round);
      for (const t of matches) if (fixed.has(t.key)) kept.set(t.key, fixed.get(t.key));
      if (matches.every((t) => fixed.has(t.key))) openRound = round + 1;
    }
    return { kept, removed: fixed.size - kept.size, openRound };
  }

  // ---------------------------------------------------------- many brackets

  /**
   * Simulates `count` brackets, writing finish codes to `codes` (n bytes per bracket) starting at bracket `offset`.
   * opts: { fixed, series } as in playSwiss.
   */
  function simulateBatch(prob, count, rng, codes, offset, opts = {}) {
    const n = prob.length;
    const draw = () => rng();
    const play = { fixed: opts.fixed || null, series: opts.series || "deciders-bo3" };
    for (let s = 0; s < count; s++) {
      const { finish } = playSwiss(prob, draw, play);
      codes.set(finish, (offset + s) * n);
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
  function runScenario(prob, { seed = 1, forced = null, fixed = null, series = "deciders-bo3", mode = "random" } = {}) {
    const trace = [];
    const draw = mode === "chalk"
      ? (round, a, b, chance) => (chance >= 0.5 ? 0 : 1)
      : (round, a, b) => hashUnit(seed, round, a, b);
    const result = playSwiss(prob, draw, { trace, forced, fixed, series });
    return { trace, ...result };
  }

  return { FINISHES, QUALIFY_CODES, PRIORITY, SERIES_RULES, mulberry32, hashUnit, seriesProb, matchKey, pairHighLow, pairGroup, swissRoundPairs, recordSwissMatch, swissFinish, playSwiss, settleFixed, simulateBatch, tally, runScenario, runPartialScenario };
});
