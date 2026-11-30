/* Resumable Swiss outcome search, independent of forecasts and bracket drafts. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./engine.js"), require("./picks.js"));
  } else {
    const S = root.MajorSim;
    Object.assign(S, factory(S, S));
  }
})(typeof self !== "undefined" ? self : this, function (engine, picks) {
  "use strict";

  const { SERIES_RULES, hashUnit, matchKey, recordSwissMatch, swissFinish, swissRoundPairs } = engine;
  const { cardProgress, flattenCard, hitsFor, isCardBusted, SLOT_HIT } = picks;
  const OUTCOMES = ["hit", "miss"];
  const HIT = 1, MISS = 2;
  const outcomeBit = (outcome) => outcome === "hit" ? HIT : MISS;
  const STAGE_MATCHES = 8 + 8 + 8 + 6 + 3;

  /**
   * Search a 16-team stage from validated settled results, including a partial open round.
   * One step handles at most one settled round, one leaf, or one proof candidate.
   * The optional limit caps scored completions, even in the default exhaustive window.
   */
  function createSwissHypothesis({ n, fixed, series = "deciders-bo3", slots, target, directions = OUTCOMES, limit }) {
    if (n !== 16) throw new Error("Swiss hypotheses require a 16-team stage");
    if (!Object.hasOwn(SERIES_RULES, series)) throw new Error("Unknown series rule: " + series);
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) throw new Error("Invalid search limit");
    const search = explore(n, new Map(fixed), SERIES_RULES[series], slots.map((teams) => teams.slice()),
      target, new Set(directions), limit);
    let done = false, result;
    return {
      step() {
        if (!done) ({ done, value: result } = search.next());
        return done;
      },
      get result() { return result; },
    };
  }

  function* explore(n, fixed, bestOf, slots, target, directions, limit) {
    const wins = new Int8Array(n), losses = new Int8Array(n);
    const opponents = Array.from({ length: n }, () => []);
    const trace = [], card = flattenCard(slots);
    const apply = ({ a, b, winner }, delta) => recordSwissMatch(wins, losses, opponents, a, b, winner, delta);
    const fixtures = (round) => swissRoundPairs(round, wins, losses, opponents).map(([a, b]) => {
      const key = matchKey(round, a, b), isFixed = fixed.has(key), winner = fixed.get(key);
      if (isFixed && winner !== a && winner !== b) throw new Error("Invalid fixed winner: " + key);
      const bo = bestOf(wins[a], losses[a]);
      return { round, a, b, winner, key, fixed: isFixed, bo, bo3: bo > 1, record: wins[a] + "–" + losses[a] };
    });

    let round = 1, matches = [];
    for (; round <= 5; round++) {
      matches = fixtures(round);
      if (matches.some((match) => !match.fixed)) break;
      for (const match of matches) {
        apply(match);
        trace.push(match);
      }
      matches = [];
      yield;
    }
    const openFixed = matches.filter((match) => match.fixed);
    if (trace.length + openFixed.length !== fixed.size) throw new Error("Fixed results must be on settled fixtures");
    const open = matches.filter((match) => !match.fixed);
    const openBits = new Map(open.map(({ key }, i) => [key, 1 << i]));
    // Every legal 16-team path has 33 matches and contains every settled result.
    const remaining = STAGE_MATCHES - fixed.size;
    const total = 2 ** remaining;
    const budget = Math.min(total, limit ?? (remaining <= 12 ? total : 2048));
    const bounded = budget < total;
    const examples = {}, proofs = {}, conditions = { hit: [], miss: [] }, counts = { hit: 0, miss: 0 };
    const common = {};
    const outcomesByAssignment = new Uint8Array(2 ** open.length);
    let visited = 0, guaranteed = null;

    function progressProof() {
      const progress = cardProgress(slots, wins, losses);
      return progress.correct >= target ? HIT : isCardBusted(progress, target) ? MISS : 0;
    }

    // A candidate can only name distinct matches from this round. Every such
    // assignment has a continuation because the fixed snapshot ends here.
    const singles = [], pairs = [];
    function candidate(matches, mask, value, singles = []) {
      let bound = 0;
      if (bounded && !guaranteed) {
        for (const match of matches) apply(match);
        bound = progressProof();
        for (const match of matches.slice().reverse()) apply(match, -1);
      }
      return { singles, matches, mask, value, bound, observed: 0 };
    }
    if (bounded) {
      for (const match of openFixed) apply(match);
      const bound = progressProof();
      if (bound) guaranteed = bound === HIT ? "hit" : "miss";
    }
    for (const match of open) {
      const mask = openBits.get(match.key);
      for (const winner of [match.a, match.b]) {
        const value = winner === match.a ? 0 : mask;
        singles.push(candidate([{ ...match, winner }], mask, value));
        yield;
      }
    }
    for (let i = 0; i < singles.length; i++) {
      for (let j = i + 1; j < singles.length; j++) {
        const a = singles[i], b = singles[j];
        if (a.mask === b.mask) continue;
        pairs.push(candidate([...a.matches, ...b.matches], a.mask | b.mask, a.value | b.value, [a, b]));
        yield;
      }
    }
    if (bounded) for (const match of openFixed.slice().reverse()) apply(match, -1);

    function* completions(round, matches, index, assignment) {
      if (round === 6) {
        yield assignment;
        return;
      }
      if (index === matches.length) {
        const next = round + 1;
        yield* completions(next, next <= 5 ? fixtures(next) : [], 0, assignment);
        return;
      }
      const match = matches[index];
      const { a, b, fixed, key } = match;
      const winners = fixed ? [match.winner] : hashUnit(1, round, a, b) < 0.5 ? [a, b] : [b, a];
      for (const winner of winners) {
        const result = fixed ? match : { ...match, winner };
        apply(result);
        trace.push(result);
        const bit = winner === b ? (openBits.get(key) ?? 0) : 0;
        yield* completions(round, matches, index + 1, assignment | bit);
        trace.pop();
        apply(result, -1);
      }
    }

    let stopReason = "limit";
    if (budget > 0) for (const assignment of completions(round, matches, 0, 0)) {
      const finish = swissFinish(wins, losses), score = hitsFor(finish, card);
      const outcome = score >= target ? "hit" : "miss";
      const found = directions.has(outcome) && !examples[outcome];
      if (found) examples[outcome] = { trace: trace.slice(), score, finish,
        scoringPicks: card.filter(([team, slot]) => SLOT_HIT[slot][finish[team]]) };
      outcomesByAssignment[assignment] |= outcomeBit(outcome);
      // Match identity includes round and both opponents: a reseeded fixture absent
      // from even one path cannot be a requirement for that outcome.
      if (!bounded) {
        if (!common[outcome]) common[outcome] = trace.filter((match) => !match.fixed);
        else if (common[outcome].length) {
          const winners = new Map(trace.map(({ key, winner }) => [key, winner]));
          common[outcome] = common[outcome].filter(({ key, winner }) => winners.get(key) === winner);
        }
      }
      counts[outcome]++;
      visited++;
      yield;
      if (visited === budget) break;
      if (bounded && found && directions.size === 1) {
        stopReason = "witness";
        break;
      }
    }

    const exhaustive = visited === total;
    if (exhaustive) {
      stopReason = "exhausted";
      if (!counts.miss) guaranteed = "hit";
      if (!counts.hit) guaranteed = "miss";
    }
    if (!guaranteed) {
      // A bounded walk can refute a singleton, but it can never certify one.
      // Only full coverage or the independent progress bound may certify a candidate.
      for (const condition of [...singles, ...pairs]) {
        for (let value = 0; value < outcomesByAssignment.length; value++) {
          if ((value & condition.mask) === condition.value) condition.observed |= outcomesByAssignment[value];
        }
        const proved = condition.bound || (exhaustive ? condition.observed : 0);
        const outcome = proved === HIT ? "hit" : proved === MISS ? "miss" : null;
        if (outcome) {
          const opposite = (HIT | MISS) ^ proved;
          if (condition.matches.length === 1 || condition.singles.every((single) => single.observed & opposite)) {
            conditions[outcome].push(condition.matches);
            proofs[outcome] ??= condition.matches;
          }
        }
        yield;
      }
    }
    const statuses = {};
    for (const outcome of OUTCOMES) {
      statuses[outcome] = !directions.has(outcome) ? "not-requested" : examples[outcome] ? "found"
        : exhaustive || (guaranteed && guaranteed !== outcome) ? "ruled-out" : "not-found";
    }
    const requirements = exhaustive ? common : null;
    return { examples, proofs, conditions, requirements, exhaustive, visited, counts, statuses, guaranteed, stopReason };
  }

  return { createSwissHypothesis };
});
