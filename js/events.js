/*
 * Event data: validation and conversion of a stage into the index-based shape used by the engine.
 *
 * Event format (see README):
 *   { id, name, sources?, teams: { key: { name, logo, adjust? } },
 *     stages: [ { id, label, startDate?, type: "swiss" | "playoffs", series?, rounds?, seeds: [key…] | null,
 *                 ratings: { asOf: { vrs, hltv }, values: { key: { vrs, hltv } } },
 *                 results?: [ { round, a, b, winner } ], cards?: [ { name, threeZero, advance, zeroThree } | { name, picks } ],
 *                 sources? } ] }
 * Teams are referenced by key; a stage's seeds are listed best seed first.
 */
(function (root, factory) {
  const engine = typeof module === "object" && module.exports ? require("./engine.js") : root.MajorSim;
  const api = factory(engine);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MajorSim = Object.assign(root.MajorSim || {}, api);
})(typeof self !== "undefined" ? self : this, function (engine) {
  "use strict";

  const STAGE_SIZE = { swiss: 16, playoffs: 8 };
  const STAGE_MATCHES = { swiss: 33, playoffs: 7 };

  /** Throws with a readable message when the event is malformed; returns the event otherwise. */
  function validateEvent(event) {
    const fail = (msg) => { throw new Error(`Event "${event && event.id}": ${msg}`); };
    if (!event || typeof event.id !== "string" || !event.id) fail("missing id");
    if (!event.teams || typeof event.teams !== "object") fail("missing teams map");
    if (!Array.isArray(event.stages) || !event.stages.length) fail("missing stages");
    const stageIds = new Set();
    for (const stage of event.stages) {
      const where = `stage "${stage.id}"`;
      if (!stage.id || stageIds.has(stage.id)) fail(`duplicate or missing stage id "${stage.id}"`);
      stageIds.add(stage.id);
      if (!STAGE_SIZE[stage.type]) fail(`${where} has unknown type "${stage.type}"`);
      if (stage.type === "swiss" && stage.series && !engine.SERIES_RULES[stage.series]) fail(`${where} has unknown series rule "${stage.series}"`);
      if (stage.seeds == null) continue; // teams not set yet
      const asOf = (stage.ratings && stage.ratings.asOf) || {};
      if (stage.startDate) {
        for (const src of ["vrs", "hltv"]) {
          if (!asOf[src]) fail(`${where} needs a ${src.toUpperCase()} snapshot date`);
          if (asOf[src] >= stage.startDate) fail(`${where} ${src.toUpperCase()} ratings are dated ${asOf[src]}, not before the stage starts (${stage.startDate})`);
        }
      }
      if (!Array.isArray(stage.seeds) || stage.seeds.length !== STAGE_SIZE[stage.type]) {
        fail(`${where} must list ${STAGE_SIZE[stage.type]} teams, found ${Array.isArray(stage.seeds) ? stage.seeds.length : 0}`);
      }
      const seen = new Set();
      for (const key of stage.seeds) {
        if (!event.teams[key]) fail(`${where} references unknown team "${key}"`);
        if (seen.has(key)) fail(`${where} lists team "${key}" twice`);
        seen.add(key);
        const r = stage.ratings && stage.ratings.values && stage.ratings.values[key];
        if (!r || !Number.isFinite(r.vrs) || !Number.isFinite(r.hltv)) fail(`${where} has no VRS / HLTV ratings for "${key}"`);
      }
      for (const res of stage.results || []) {
        for (const k of [res.a, res.b, res.winner]) if (!seen.has(k)) fail(`${where} result references team "${k}" not in the stage`);
        if (res.winner !== res.a && res.winner !== res.b) fail(`${where} result winner "${res.winner}" did not play`);
      }
    }
    return event;
  }

  /**
   * Converts one stage into the shape the simulator uses: teams in seed order (index = seed - 1),
   * results as matchKey -> winner index, cards as index slots. Returns null when the stage has no teams yet.
   */
  function stageView(event, stageId) {
    const stage = event.stages.find((s) => s.id === stageId);
    if (!stage) throw new Error(`Event "${event.id}" has no stage "${stageId}"`);
    const base = {
      eventId: event.id, eventName: event.name, id: stage.id, label: stage.label, type: stage.type, startDate: stage.startDate || null,
      series: stage.series || "deciders-bo3", rounds: stage.rounds || [3, 3, 5],
      ratingsAsOf: (stage.ratings && stage.ratings.asOf) || {}, sources: [...(event.sources || []), ...(stage.sources || [])],
      totalMatches: STAGE_MATCHES[stage.type],
    };
    if (!stage.seeds) return { ...base, teams: null, keys: null, results: new Map(), cards: [] };
    const keys = stage.seeds;
    const index = Object.fromEntries(keys.map((k, i) => [k, i]));
    const teams = keys.map((key) => {
      const t = event.teams[key], r = stage.ratings.values[key];
      return { key, name: t.name, logo: t.logo, vrs: r.vrs, hltv: r.hltv, adjust: t.adjust || 0 };
    });
    const results = new Map((stage.results || []).map((r) => [engine.matchKey(r.round, index[r.a], index[r.b]), index[r.winner]]));
    const toIndex = (k) => (k in index ? index[k] : -1);
    const cards = (stage.cards || []).map((c) => (stage.type === "playoffs"
      ? { name: c.name, picks: (c.picks || []).concat(new Array(7).fill(null)).slice(0, 7).map(toIndex) }
      : { name: c.name, slots: [c.threeZero, c.advance, c.zeroThree].map((list) => (list || []).map(toIndex)) }));
    return { ...base, teams, keys, results, cards };
  }

  /**
   * Manual Elo adjustment in effect per team of a stage: the stage override if any, else the event-wide value set by
   * the user, else the event file's default for that team.
   */
  const effectiveAdjusts = (teams, eventAdjusts, overrides) => teams.map((t) =>
    t.key in overrides ? overrides[t.key] : t.key in eventAdjusts ? eventAdjusts[t.key] : t.adjust || 0);

  /** Picks lock once a stage has any real result or its first day has passed (today as YYYY-MM-DD, local). */
  const isLocked = (view, resultCount, today) => resultCount > 0 || (!!view.startDate && today > view.startDate);

  /**
   * Card mode. While editing: "build" before the lock or at the Picks lock point, "edit" (with the locked note) after it.
   * Not editing: "tracking", the compact ticket view.
   */
  const cardMode = (locked, viewingPoint, editing) => (!editing ? "tracking" : locked && viewingPoint > 0 ? "edit" : "build");

  /** Whether a stage opens in the builder: only when it is not locked yet and a card still has empty picks. */
  const editsByDefault = (locked, anyIncomplete) => !locked && anyIncomplete;

  /** Real results of rounds 1..round only (Map matchKey -> winner). */
  const resultsUpTo = (results, round) => new Map([...results].filter(([key]) => Number(key.split(":")[0]) <= round));

  /** Cache key of a trend point: settings plus exactly the real results it fixes. */
  const trendPointKey = (settingsKey, results, round) => settingsKey + "|" + JSON.stringify([...resultsUpTo(results, round)].sort());

  /**
   * Which trend points still need a simulation: points 0..lastRound whose cached key differs from the wanted key.
   * `cached` maps point -> key of the data it holds.
   */
  function planTrend(cached, settingsKey, results, lastRound) {
    const todo = [];
    for (let r = 0; r <= lastRound; r++) if (cached.get(r) !== trendPointKey(settingsKey, results, r)) todo.push(r);
    return todo;
  }

  /** "unset" (teams not known), "upcoming", "live" or "finished", from the number of real results. */
  function stageStatus(view, resultCount) {
    if (!view.teams) return "unset";
    if (!resultCount) return "upcoming";
    return resultCount >= view.totalMatches ? "finished" : "live";
  }

  /**
   * Checks a Swiss stage's shipped results against the pairing rules.
   * Returns { kept: Map, warnings: [string] } where warnings name each ignored result.
   */
  function checkShippedResults(view) {
    if (!view.teams || !view.results.size) return { kept: new Map(view.results), warnings: [] };
    const flat = view.teams.map(() => view.teams.map(() => 0.5));
    const playoffs = view.type === "playoffs";
    const { kept } = playoffs ? bracketEngine().settleBracket(view.results) : engine.settleFixed(flat, view.results, view.series);
    const warnings = [];
    for (const [key, winner] of view.results) {
      if (kept.has(key)) continue;
      const [round, a, b] = key.split(":").map(Number);
      warnings.push(`${playoffs ? ["Quarterfinal", "Semifinal", "Grand final"][round - 1] : "Round " + round}: ${view.teams[a].name} vs ${view.teams[b].name} (won by ${view.teams[winner].name}) does not match the ${playoffs ? "bracket" : "pairing rules"} and was ignored.`);
    }
    return { kept, warnings };
  }

  // The playoff engine loads after this module in the browser; resolve it when needed.
  const bracketEngine = () => (typeof module === "object" && module.exports ? require("./playoffs.js") : engine);

  return { STAGE_SIZE, STAGE_MATCHES, validateEvent, stageView, effectiveAdjusts, isLocked, cardMode, editsByDefault, resultsUpTo, trendPointKey, planTrend, stageStatus, checkShippedResults };
});
