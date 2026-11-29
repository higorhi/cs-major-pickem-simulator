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
  const nextBracketPairs = (round, winners) => round === 1
    ? [[winners[0], winners[1]], [winners[2], winners[3]]]
    : [[winners[0], winners[1]]];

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
      pairs = nextBracketPairs(round, winners);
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

  /**
   * Returns all seven slots in bracket order using only fixed results and pins (fixed takes precedence).
   * A feeder without a winner leaves its participant null; key and chance need both participants.
   * Undecided matches have a null winner. Champion and reach are null until the final is decided.
   */
  function runPartialBracketScenario(prob, { fixed = null, forced = null, rounds = [3, 3, 5] } = {}) {
    const trace = [];
    const reach = new Uint8Array(8);
    let pairs = QUARTERFINALS;
    for (let round = 1; round <= 3; round++) {
      const bo = rounds[round - 1];
      const winners = pairs.map(([a, b], slot) => {
        const known = a !== null && b !== null;
        const key = known ? engine.matchKey(round, a, b) : null;
        const chance = known ? engine.seriesProb(prob[a][b], bo) : null;
        const isFixed = known && !!fixed && fixed.has(key);
        const winner = !known ? null : isFixed ? fixed.get(key) : forced?.get(key) ?? null;
        trace.push({ round, slot, key, a, b, winner, chance, bo, fixed: isFixed });
        if (winner !== null) reach[winner] = round;
        return winner;
      });
      if (round === 3) {
        const champion = winners[0];
        return { trace, reach: champion === null ? null : reach, champion };
      }
      pairs = nextBracketPairs(round, winners);
    }
  }

  // ------------------------------------------------------------ playoff Pick'Em cards
  //
  // A card is 7 picks [qf0, qf1, qf2, qf3, sf0, sf1, final] (team indices, -1 = empty). Semifinal 0 is chosen from the
  // picks of quarterfinals 0 and 1, semifinal 1 from quarterfinals 2 and 3, the final from the two semifinal picks.
  // Both cards and real outcomes are brackets, encoded as 7 bits: bit i (i < 4) = the second team of quarterfinal i won,
  // bit 4 / 5 = the semifinal went to the winner of the second feeding quarterfinal, bit 6 = the second semifinalist won.

  const EMPTY_CARD = () => [-1, -1, -1, -1, -1, -1, -1];

  /** Teams of a fully specified bracket (7-bit code) as [qf0..qf3 winners, sf0, sf1, champion]. */
  function decodeBracket(code) {
    const qf = QUARTERFINALS.map(([a, b], i) => ((code >> i) & 1 ? b : a));
    const sf0 = (code >> 4) & 1 ? qf[1] : qf[0], sf1 = (code >> 5) & 1 ? qf[3] : qf[2];
    return [...qf, sf0, sf1, (code >> 6) & 1 ? sf1 : sf0];
  }
  const BRACKETS = Array.from({ length: 128 }, (_, c) => decodeBracket(c));

  /** Bracket code of a complete, consistent card, or -1. */
  function cardCode(picks) {
    for (let c = 0; c < 128; c++) if (BRACKETS[c].every((t, i) => t === picks[i])) return c;
    return -1;
  }
  const isPlayoffCardValid = (picks) => cardCode(picks) >= 0;

  function playoffConsensus(cards) {
    const categories = [new Map(), new Map()];
    let total = 0;
    cards.forEach(({ picks }, card) => {
      if (!isPlayoffCardValid(picks)) return;
      total++;
      [[picks[6]], picks.slice(4, 6)].forEach((teams, category) => teams.forEach((team) => {
        const bucket = categories[category];
        if (!bucket.has(team)) bucket.set(team, []);
        bucket.get(team).push(card);
      }));
    });
    return { total, categories };
  }

  /** Sets one pick and clears later picks that no longer follow from it. */
  function setPlayoffPick(picks, slot, team) {
    const next = [...picks];
    next[slot] = team;
    const ok = (slotIdx, from) => next[slotIdx] === -1 || from.includes(next[slotIdx]);
    if (!ok(4, [next[0], next[1]])) next[4] = -1;
    if (!ok(5, [next[2], next[3]])) next[5] = -1;
    if (!ok(6, [next[4], next[5]])) next[6] = -1;
    return next;
  }

  /** Actual bracket code of one simulated playoff (8 reach codes starting at `base`). */
  function outcomeCode(codes, base) {
    let code = 0;
    QUARTERFINALS.forEach(([, b], i) => { if (codes[base + b] >= 1) code |= 1 << i; });
    const [q0, q1, q2, q3] = QUARTERFINALS.map(([a, b]) => (codes[base + a] >= 1 ? a : b));
    if (codes[base + q1] >= 2) code |= 1 << 4;
    if (codes[base + q3] >= 2) code |= 1 << 5;
    const s1 = codes[base + q2] >= 2 ? q2 : q3;
    if (codes[base + s1] === 3) code |= 1 << 6;
    return code;
  }

  /** How often each of the 128 possible real brackets occurred in the simulations. */
  function outcomeHistogram(codes, count) {
    const hist = new Float64Array(128);
    for (let s = 0; s < count; s++) hist[outcomeCode(codes, s * 8)]++;
    return hist;
  }

  /** Correct quarterfinal, semifinal and final picks of a card against one real bracket. */
  function playoffHits(picks, outcome) {
    const real = BRACKETS[outcome];
    let qf = 0, sf = 0;
    for (let i = 0; i < 4; i++) if (picks[i] >= 0 && picks[i] === real[i]) qf++;
    for (let i = 4; i < 6; i++) if (picks[i] >= 0 && picks[i] === real[i]) sf++;
    return { qf, sf, champ: picks[6] >= 0 && picks[6] === real[6] ? 1 : 0 };
  }

  /**
   * Chances of Valve's three playoff challenges (2+ quarterfinals, 1+ semifinal, champion), all three together,
   * and the expected number of correct picks, from an outcome histogram.
   */
  function playoffCardStats(picks, hist) {
    let total = 0, qf2 = 0, sf1 = 0, champ = 0, all = 0, expected = 0;
    for (let o = 0; o < 128; o++) {
      const w = hist[o]; if (!w) continue;
      const h = playoffHits(picks, o);
      total += w;
      if (h.qf >= 2) qf2 += w;
      if (h.sf >= 1) sf1 += w;
      if (h.champ) champ += w;
      if (h.qf >= 2 && h.sf >= 1 && h.champ) all += w;
      expected += w * (h.qf + h.sf + h.champ);
    }
    const f = (x) => (total ? x / total : 0);
    return { qf2: f(qf2), sf1: f(sf1), champ: f(champ), all: f(all), expected: f(expected) };
  }

  const PLAYOFF_GOALS = {
    all: (s) => [s.all, s.expected],
    champ: (s) => [s.champ, s.all, s.expected],
    exp: (s) => [s.expected, s.all],
  };

  /** Best of the 128 possible cards for a goal ("all", "champ" or "exp"), ties broken by the goal's secondary keys. */
  function bestPlayoffCard(hist, goal = "all") {
    const key = PLAYOFF_GOALS[goal];
    const better = (k, b) => {
      for (let i = 0; i < k.length; i++) { if (k[i] > b[i] + 1e-12) return true; if (k[i] < b[i] - 1e-12) return false; }
      return false;
    };
    let best = 0, bestKey = key(playoffCardStats(BRACKETS[0], hist));
    for (let c = 1; c < 128; c++) {
      const k = key(playoffCardStats(BRACKETS[c], hist));
      if (better(k, bestKey)) { best = c; bestKey = k; }
    }
    return [...BRACKETS[best]];
  }

  /** Status of each pick from real results (Map matchKey -> winner): "correct", "wrong" or "open". */
  function playoffPickStatus(picks, fixed) {
    const won = (round, team) => [...fixed].some(([key, w]) => w === team && Number(key.split(":")[0]) === round);
    const lost = (team) => [...fixed].some(([key, w]) => w !== team && key.split(":").slice(1).map(Number).includes(team));
    return picks.map((t, i) => {
      if (t < 0) return "open";
      const round = i < 4 ? 1 : i < 6 ? 2 : 3;
      if (won(round, t)) return "correct";
      return lost(t) ? "wrong" : "open";
    });
  }

  /**
   * Whether real results already rule out all three playoff goals (2+ quarterfinals, 1+ semifinal, champion),
   * from playoffPickStatus.
   */
  function isPlayoffCardBusted(status) {
    const alive = (from, to) => status.slice(from, to).filter((s) => s !== "wrong").length;
    return alive(0, 4) < 2 || alive(4, 6) < 1 || status[6] === "wrong";
  }

  function isPlayoffCardClinched(status) {
    const correct = (from, to) => status.slice(from, to).filter((s) => s === "correct").length;
    return correct(0, 4) >= 2 && correct(4, 6) >= 1 && status[6] === "correct";
  }

  return {
    QUARTERFINALS, REACH_LABELS, ROUND_NAMES, playBracket, settleBracket, simulateBracket, tallyReach, runBracketScenario, runPartialBracketScenario,
    EMPTY_CARD, decodeBracket, cardCode, isPlayoffCardValid, playoffConsensus, setPlayoffPick, outcomeCode, outcomeHistogram,
    playoffHits, playoffCardStats, bestPlayoffCard, playoffPickStatus, isPlayoffCardBusted, isPlayoffCardClinched,
  };
});
