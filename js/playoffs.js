/*
 * Playoff engine: 8-team single-elimination bracket (Valve Major supplemental rulebook). Pure logic.
 *
 * Seeds are team indices 0..7 (index 0 = seed 1). Bracket A: 1v8 and 4v5; bracket B: 2v7 and 3v6.
 * The winners of each bracket meet in a semifinal; the semifinal winners meet in the grand final.
 * Rounds are numbered 1 (quarterfinals), 2 (semifinals), 3 (grand final); matches use the engine's matchKey.
 * Reach codes per team: 0 = lost quarterfinal, 1 = lost semifinal, 2 = lost final, 3 = champion.
 */
(function (root, factory) {
  const engine = typeof module === "object" && module.exports ? require("./engine.js") : root.MajorSim;
  const api = factory(engine);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MajorSim = Object.assign(root.MajorSim || {}, api);
})(typeof self !== "undefined" ? self : this, function (engine) {
  "use strict";

  const QUARTERFINALS = [[0, 7], [3, 4], [1, 6], [2, 5]];
  const REACH_LABELS = ["Lost QF", "Lost SF", "Lost final", "Champion"];
  const ROUND_NAMES = ["Quarterfinals", "Semifinals", "Grand final"];

  /**
   * Plays one bracket.
   * @param prob   prob[a][b] = chance a beats b on one map.
   * @param draw   draw(round, a, b, chance) -> number in [0,1); a wins when draw < chance.
   * @param opts   { rounds: best-of per round (default [3, 3, 5]), fixed, forced: Map(matchKey -> winner), trace: [] }
   * @returns      { reach: Uint8Array(8), champion }
   */
  function playBracket(prob, draw, opts = {}) {
    const { rounds = [3, 3, 5], fixed = null, forced = null, trace = null } = opts;
    const reach = new Uint8Array(8);
    let pairs = QUARTERFINALS;
    let champion = -1;
    for (let round = 1; round <= 3; round++) {
      const winners = [];
      pairs.forEach(([a, b], slot) => {
        const bo = rounds[round - 1];
        const chance = engine.seriesProb(prob[a][b], bo);
        const key = engine.matchKey(round, a, b);
        let winner = draw(round, a, b, chance) < chance ? a : b;
        const isFixed = !!fixed && fixed.has(key);
        if (isFixed) winner = fixed.get(key);
        else if (forced && forced.has(key)) winner = forced.get(key);
        if (trace) trace.push({ round, slot, key, a, b, winner, chance, bo, fixed: isFixed });
        reach[winner] = round;
        winners.push(winner);
      });
      if (round === 3) { champion = winners[0]; reach[champion] = 3; }
      pairs = round === 1 ? [[winners[0], winners[1]], [winners[2], winners[3]]] : [[winners[0], winners[1]]];
    }
    return { reach, champion };
  }

  /** Keeps real results on matches that actually happen given earlier real results. Same shape as engine.settleFixed. */
  function settleBracket(fixed) {
    const trace = [];
    playBracket(Array.from({ length: 8 }, () => new Array(8).fill(0.5)), () => 0.5, { fixed, trace });
    const kept = new Map();
    for (const t of trace) {
      if (!fixed.has(t.key)) continue;
      // A semifinal or final result only counts once both feeding matches are real.
      const feeders = t.round === 1 ? [] : trace.filter((x) => x.round === t.round - 1 && Math.floor(x.slot / 2) === t.slot);
      if (feeders.every((x) => kept.has(x.key))) kept.set(t.key, fixed.get(t.key));
    }
    const decided = (round) => trace.filter((t) => t.round === round).every((t) => kept.has(t.key));
    const openRound = !decided(1) ? 1 : !decided(2) ? 2 : !decided(3) ? 3 : 4;
    return { kept, removed: fixed.size - kept.size, openRound };
  }

  /** Simulates `count` brackets into `codes` (8 reach codes per bracket) starting at bracket `offset`. */
  function simulateBracket(prob, count, rng, codes, offset, opts = {}) {
    const draw = () => rng();
    const play = { rounds: opts.rounds || [3, 3, 5], fixed: opts.fixed || null };
    for (let s = 0; s < count; s++) codes.set(playBracket(prob, draw, play).reach, (offset + s) * 8);
  }

  /** counts[team][reach code] from a flat codes array. */
  function tallyReach(codes, total) {
    const counts = Array.from({ length: 8 }, () => [0, 0, 0, 0]);
    for (let s = 0; s < total; s++) for (let t = 0; t < 8; t++) counts[t][codes[s * 8 + t]]++;
    return counts;
  }

  /** One deterministic bracket for the scenario view. mode: "random" | "chalk". */
  function runBracketScenario(prob, { seed = 1, forced = null, fixed = null, rounds = [3, 3, 5], mode = "random" } = {}) {
    const trace = [];
    const draw = mode === "chalk"
      ? (round, a, b, chance) => (chance >= 0.5 ? 0 : 1)
      : (round, a, b) => engine.hashUnit(seed, round, a, b);
    return { trace, ...playBracket(prob, draw, { rounds, fixed, forced, trace }) };
  }

  return { QUARTERFINALS, REACH_LABELS, ROUND_NAMES, playBracket, settleBracket, simulateBracket, tallyReach, runBracketScenario };
});
