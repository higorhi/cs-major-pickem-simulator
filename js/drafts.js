/* Read-only Swiss draft reconciliation and paired completion forecasts. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./engine.js"), require("./storage.js"), require("./picks.js"));
  } else {
    const S = root.MajorSim;
    Object.assign(S, factory(S, S, S));
  }
})(typeof self !== "undefined" ? self : this, function (engine, storage, picks) {
  "use strict";

  function resolveSwissDraft(entries, keys, fixed, series) {
    const forced = storage.resultsFromKeys(entries, keys);
    const neutral = keys.map(() => keys.map(() => 0.5));
    const view = engine.runPartialScenario(neutral, { fixed, forced, series });
    const pins = new Map(view.trace.filter((match) => !match.fixed && forced.has(match.key))
      .map(({ key, winner }) => [key, winner]));
    const inactive = entries.flatMap((entry) => {
      const a = keys.indexOf(entry.a), b = keys.indexOf(entry.b);
      const key = a < 0 || b < 0 ? null : engine.matchKey(entry.round, a, b);
      if (pins.has(key)) return [];
      return [{ ...entry, reason: fixed.has(key) ? "recorded" : "unavailable" }];
    });
    return { ...view, pins, inactive };
  }

  function swissDraftDifferences(...sides) {
    const traces = sides.map((side) => new Map(side.trace.map((match) => [match.key, match])));
    const winners = [], fixtures = [];
    for (const key of new Set(traces.flatMap((trace) => [...trace.keys()]))) {
      const matches = traces.map((trace) => trace.get(key));
      if (matches.some((match) => !match)) fixtures.push(matches);
      else if (matches.some(({ winner }) => winner !== matches[0].winner)) winners.push(matches);
    }
    return { winners, fixtures };
  }

  function* forecastSwissDrafts({ sides, fixed, series, cards, target, models, count, seed }) {
    const results = sides.map((side) => side.finish ? {
      cards: cards.map((card) => picks.hitsFor(side.finish, card)),
      teams: Array.from(side.finish, (finish) => Number(finish < 3)), complete: true,
    } : { cards: cards.map(() => 0), teams: models[0].map(() => 0), complete: false });
    for (let index = 0; index < sides.length; index++) {
      const result = results[index];
      if (result.complete) continue;
      const rng = engine.mulberry32(seed);
      const draws = Array.from({ length: count }, () => Math.floor(rng() * 2 ** 32));
      const opts = { fixed, forced: sides[index].pins, series };
      for (const model of models) for (const draw of draws) {
        const { finish } = engine.playSwiss(model, (round, a, b) => engine.hashUnit(draw, round, a, b), opts);
        cards.forEach((card, i) => { if (picks.hitsFor(finish, card) >= target) result.cards[i]++; });
        finish.forEach((value, i) => { if (value < 3) result.teams[i]++; });
        yield;
      }
      const total = models.length * count;
      result.cards = result.cards.map((n) => n / total);
      result.teams = result.teams.map((n) => n / total);
    }
    return results;
  }

  function draftTargetOutcome(progress, target) {
    if (progress.correct >= target) return 1;
    if (picks.isCardBusted(progress, target)) return 0;
    return null;
  }

  return { draftTargetOutcome, resolveSwissDraft, swissDraftDifferences, forecastSwissDrafts };
});
