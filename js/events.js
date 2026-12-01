/*
 * Event data: validation and conversion of a stage into the index-based shape used by the engine.
 *
 * Event format (see README):
 *   { id, name, sources?, teams: { key: { name, logo, adjust? } },
 *     stages: [ { id, label, startDate?, type: "swiss" | "playoffs", series?, rounds?, seeds: [key…] | null,
 *                 qualification?: { from, invites? },
 *                 rankingDates?: { vrs, hltv },
 *                 ratings?: { asOf: { vrs, hltv }, values: { key: { vrs, hltv } } },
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

  const QUALIFIER_COUNT = 8;
  const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  /** Throws for invalid event structure; unusable snapshots and individual results are handled in the view. */
  function validateEvent(event) {
    const fail = (msg) => { throw new Error(`Event "${event && event.id}": ${msg}`); };
    if (!event || typeof event.id !== "string" || !event.id) fail("missing id");
    if (!event.teams || typeof event.teams !== "object") fail("missing teams map");
    if (!Array.isArray(event.stages) || !event.stages.length) fail("missing stages");
    const earlierStages = new Map();
    function checkKeys(list, count, where, kind) {
      if (!Array.isArray(list) || list.length !== count) {
        fail(`${where} must list ${count} ${kind}, found ${Array.isArray(list) ? list.length : 0}`);
      }
      const seen = new Set();
      for (const key of list) {
        if (typeof key !== "string" || !hasOwn(event.teams, key) || !event.teams[key]) {
          fail(`${where} references unknown team "${key}"`);
        }
        if (seen.has(key)) fail(`${where} lists team "${key}" twice`);
        seen.add(key);
      }
    }
    for (const stage of event.stages) {
      const where = `stage "${stage.id}"`;
      if (typeof stage.id !== "string" || !stage.id || earlierStages.has(stage.id)) fail(`duplicate or missing stage id "${stage.id}"`);
      if (typeof stage.type !== "string" || !hasOwn(STAGE_SIZE, stage.type)) fail(`${where} has unknown type "${stage.type}"`);
      if (stage.type === "swiss" && stage.series != null && (typeof stage.series !== "string" || !hasOwn(engine.SERIES_RULES, stage.series))) {
        fail(`${where} has unknown series rule "${stage.series}"`);
      }
      if (stage.type === "playoffs" && stage.rounds != null && (!Array.isArray(stage.rounds) || stage.rounds.length !== 3 ||
        [...stage.rounds].some((bo) => !Number.isSafeInteger(bo) || bo < 1 || bo % 2 === 0))) {
        fail(`${where} must declare three odd positive playoff series lengths`);
      }
      if (stage.seeds != null) checkKeys(stage.seeds, STAGE_SIZE[stage.type], where, "teams");
      if (stage.qualification != null) {
        const { from, invites = [] } = stage.qualification;
        if (earlierStages.get(from) !== "swiss") fail(`${where} qualification must reference an earlier Swiss stage, found "${from}"`);
        checkKeys(invites, STAGE_SIZE[stage.type] - QUALIFIER_COUNT, where, "qualification invites");
      }
      if (stage.results != null && !Array.isArray(stage.results)) fail(`${where} results must be an array`);
      earlierStages.set(stage.id, stage.type);
    }
    return event;
  }

  function isIsoDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const time = Date.parse(value);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
  }

  const publishedText = (value) => typeof value === "string" && value.trim().length > 0;
  function publishedSource(source) {
    if (!publishedText(source?.label) || !publishedText(source?.url) || !/^https?:\/\//i.test(source.url)) return null;
    try {
      const url = new URL(source.url);
      return url.username || url.password ? null : { label: source.label, url: url.href };
    } catch { return null; }
  }

  function publishedLineup(snapshot) {
    if (!isIsoDate(snapshot?.asOf) || !Array.isArray(snapshot.sources) || !Array.isArray(snapshot.players)) return null;
    const sources = snapshot.sources.map(publishedSource).filter(Boolean);
    const { players } = snapshot;
    if (!sources.length || players.length !== 5 || !players.every((player) => publishedText(player?.name)) ||
        new Set(players.map(({ name }) => name.trim().toLowerCase())).size !== 5) return null;
    return { asOf: snapshot.asOf, sources, players: players.map(({ name, standIn, replaces }) => ({ name,
      ...(standIn === true ? { standIn, ...(publishedText(replaces) ? { replaces } : {}) } : {}),
    })) };
  }

  const rankingSystems = ["vrs", "hltv"];

  function rankingEdition(edition, asOf, cutoff) {
    const source = publishedSource(edition?.source);
    if (!source || !isIsoDate(asOf) || !isIsoDate(cutoff) || asOf >= cutoff) return null;
    return { asOf, source, entries: edition.entries };
  }

  function stageRankings(event, stage) {
    return Object.fromEntries(rankingSystems.map((system) => {
      const date = stage.rankingDates?.[system];
      const edition = event.rankingEditions?.[system]?.[date];
      return [system, rankingEdition(edition, date, stage.startDate)];
    }));
  }

  function rankingEntry(edition, key) {
    const entries = edition?.entries;
    const { rank, points } = (entries && hasOwn(entries, key) ? entries[key] : null) ?? {};
    return { rank: Number.isSafeInteger(rank) && rank > 0 ? rank : null,
      points: Number.isFinite(points) && points >= 0 ? points : null };
  }

  function majorTeamDirectory(event, stageKeys, { all = false, sort = "vrs", stageId } = {}) {
    const stage = event.stages.find(({ id }) => id === stageId);
    const rankings = stage?.rankingDates ? stageRankings(event, stage) : Object.fromEntries(rankingSystems.map((system) => {
      const edition = event.majorRankings?.[system];
      const source = publishedSource(edition?.source);
      const opens = event.stages[0]?.startDate;
      return [system, source && isIsoDate(edition.asOf) && (!isIsoDate(opens) || edition.asOf < opens)
        ? { source, asOf: edition.asOf, entries: edition.entries } : null];
    }));
    const editions = Object.fromEntries(rankingSystems.map((system) => {
      const edition = rankings[system];
      return [system, edition && { asOf: edition.asOf, source: edition.source }];
    }));
    const rows = (all ? Object.keys(event.teams) : stageKeys || []).filter((key) => hasOwn(event.teams, key)).map((key) => {
      const { name, logo } = event.teams[key];
      const snapshot = event.majorRoster && hasOwn(event.majorRoster, key) ? event.majorRoster[key] : null;
      const roster = publishedLineup(snapshot);
      if (roster) roster.corrections = (Array.isArray(snapshot.corrections) ? snapshot.corrections : []).flatMap((item) => {
        const correction = publishedLineup(item);
        if (!correction || (item.stage != null && !event.stages.some(({ id }) => id === item.stage))) return [];
        return [{ ...correction, ...(item.stage != null ? { stage: item.stage } : {}) }];
      }).sort((a, b) => a.asOf.localeCompare(b.asOf));
      const row = { key, name, logo, roster };
      for (const system of rankingSystems) row[system] = rankingEntry(rankings[system], key);
      return row;
    });
    const by = sort === "hltv" ? "hltv" : "vrs";
    rows.sort((a, b) => (a[by].rank ?? Infinity) - (b[by].rank ?? Infinity) ||
      (b[by].points ?? -Infinity) - (a[by].points ?? -Infinity) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    return { editions, rows, pending: !all && stageKeys == null };
  }

  function buildStageView(event, stage, keys, qualification, savedResults) {
    const rankings = stage.rankingDates ? stageRankings(event, stage) : null;
    const ratingsAsOf = rankings
      ? Object.fromEntries(rankingSystems.map((system) => [system, rankings[system]?.asOf ?? null]))
      : stage.ratings?.asOf || {};
    const legacyRatings = stage.ratings?.values;
    const score = (key, system) => rankings ? rankingEntry(rankings[system], key).points
      : legacyRatings && hasOwn(legacyRatings, key) ? legacyRatings[key]?.[system] : null;
    const ratingReady = Boolean(keys && isIsoDate(stage.startDate) &&
      rankingSystems.every((system) => isIsoDate(ratingsAsOf[system]) && ratingsAsOf[system] < stage.startDate &&
        keys.every((key) => Number.isFinite(score(key, system)))));
    const rankingSources = rankings ? Object.values(rankings).flatMap((edition) => edition ? [edition.source] : []) : [];
    const index = new Map((keys || []).map((key, i) => [key, i]));
    const base = {
      eventId: event.id, eventName: event.name, id: stage.id, label: stage.label, type: stage.type, startDate: stage.startDate || null,
      series: stage.series || "deciders-bo3", rounds: stage.rounds || [3, 3, 5],
      ratingsAsOf, ratingReady, sources: [...(event.sources || []), ...(stage.sources || []), ...rankingSources],
      totalMatches: STAGE_MATCHES[stage.type], qualification, keys,
    };
    const teams = keys && keys.map((key) => {
      const t = event.teams[key];
      return { key, name: t.name, logo: t.logo, vrs: ratingReady ? score(key, "vrs") : null,
        hltv: ratingReady ? score(key, "hltv") : null, adjust: t.adjust || 0 };
    });
    const toIndex = (key) => index.get(key) ?? -1;
    const cards = !keys ? [] : (stage.cards || []).map((c) => (stage.type === "playoffs"
      ? { name: c.name, picks: (c.picks || []).concat(new Array(7).fill(null)).slice(0, 7).map(toIndex) }
      : { name: c.name, slots: [c.threeZero, c.advance, c.zeroThree].map((list) => (list || []).map(toIndex)) }));
    const settled = settleStage(event, base, index, stage.results || [], savedResults);
    return { ...base, teams, cards, ...settled };
  }

  /** Validate a complete official preset without applying it to the user's timeline. */
  function officialStageView(event, stageId) {
    const stage = event.stages.find((s) => s.id === stageId);
    if (stage?.type !== "swiss" || !stage.seeds || !stage.officialResults?.length) return null;
    const view = buildStageView(event, { ...stage, results: [] }, stage.seeds, null, stage.officialResults);
    return view.results.size === view.totalMatches && !view.warnings.length && !view.inactiveResults.length ? view : null;
  }

  /** Static compatibility path: only this stage's explicit field and bundled results are used. */
  function stageView(event, stageId) {
    const stage = event.stages.find((s) => s.id === stageId);
    if (!stage) throw new Error(`Event "${event.id}" has no stage "${stageId}"`);
    return buildStageView(event, stage, stage.seeds ?? null, null, []);
  }

  /** Recompute in event order from canonical, team-key real results. Does not modify event or saved data. */
  function resolveEvent(event, savedResultsForStage = () => []) {
    validateEvent(event);
    const resolved = new Map();
    for (const stage of event.stages) {
      let keys = stage.seeds ?? null;
      let qualification = null;
      if (stage.qualification) {
        const { from, invites = [] } = stage.qualification;
        qualification = { from, settled: true };
        if (!keys) {
          const qualifiers = resolved.get(from).qualifiers;
          if (!qualifiers) qualification = { from, settled: false, reason: "source-incomplete" };
          else if (invites.some((key) => qualifiers.includes(key))) {
            qualification = { from, settled: false, reason: "invite-collision" };
          } else keys = [...invites, ...qualifiers];
        }
      }
      resolved.set(stage.id, buildStageView(event, stage, keys, qualification, savedResultsForStage(stage.id)));
    }
    return resolved;
  }

  /**
   * Effective Elo per team: explicit stage override, then stage suggestion, then event-wide adjustment, then team default.
   */
  const effectiveAdjusts = (teams, eventAdjusts, overrides, formRows) => teams.map((t) =>
    t.key in overrides ? overrides[t.key] : formRows?.[t.key]?.elo ?? (t.key in eventAdjusts ? eventAdjusts[t.key] : t.adjust || 0));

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

  function rankQualifiers(keys, { trace, wins, losses }) {
    const buchholz = keys.map(() => 0);
    for (const { a, b } of trace) {
      buchholz[a] += wins[b] - losses[b];
      buchholz[b] += wins[a] - losses[a];
    }
    const advancing = keys.map((_, i) => i).filter((i) => wins[i] === 3);
    if (advancing.length !== QUALIFIER_COUNT) return null;
    return advancing.sort((a, b) => losses[a] - losses[b] || buchholz[b] - buchholz[a] || a - b).map((i) => keys[i]);
  }

  function settleStage(event, view, index, bundled, saved) {
    const results = new Map(), shippedResults = new Map(), warnings = [], replaced = [];
    const inactive = new Set();
    const playoffs = view.type === "playoffs";
    const maxRound = playoffs ? 3 : 5;
    const teamName = (key) => typeof key !== "string" ? "?" :
      (hasOwn(event.teams, key) ? event.teams[key]?.name : null) || key;
    const warn = (r) => warnings.push({ code: "badResult", values: {
      round: Number.isInteger(r?.round) ? r.round : "?", a: teamName(r?.a), b: teamName(r?.b), winner: teamName(r?.winner), playoffs,
    } });
    function candidates(list, official) {
      const byFixture = new Map();
      list.forEach((r, pos) => {
        if (!r || !Number.isInteger(r.round) || r.round < 1 || r.round > maxRound ||
          typeof r.a !== "string" || !r.a || typeof r.b !== "string" || !r.b || r.a === r.b ||
          (r.winner !== r.a && r.winner !== r.b)) {
          warn(r);
          return;
        }
        if (!index.has(r.a) || !index.has(r.b)) {
          if (official) warn(r);
          else inactive.add(pos);
          return;
        }
        const key = engine.matchKey(r.round, index.get(r.a), index.get(r.b));
        if (byFixture.has(key)) warn(r);
        else byFixture.set(key, { winner: index.get(r.winner), pos, raw: r });
      });
      return byFixture;
    }
    const savedList = Array.isArray(saved) ? saved : [];
    const shipped = candidates(bundled, true);
    const entered = candidates(savedList, false);
    const fixed = new Map();
    for (const [key, entry] of entered) fixed.set(key, entry.winner);
    for (const [key, entry] of shipped) fixed.set(key, entry.winner);

    let qualifiers = null;
    if (fixed.size) {
      // Neutral probabilities only serve the partial walkers; no simulated winner or probability leaves this function.
      const flat = view.keys.map(() => view.keys.map(() => 0.5));
      const walked = playoffs ? bracketEngine().runPartialBracketScenario(flat, { fixed, rounds: view.rounds })
        : engine.runPartialScenario(flat, { fixed, series: view.series });
      for (const { key, winner } of walked.trace) {
        if (winner === null) continue;
        results.set(key, winner);
        if (!shipped.has(key)) continue;
        shippedResults.set(key, winner);
        if (entered.has(key) && entered.get(key).winner !== winner) replaced.push(key);
      }
      for (const [key, { raw }] of shipped) if (!results.has(key)) warn(raw);
      for (const [key, { pos }] of entered) if (!results.has(key)) inactive.add(pos);
      if (!playoffs && results.size === STAGE_MATCHES.swiss && walked.finish) qualifiers = rankQualifiers(view.keys, walked);
    }
    return { results, shippedResults, warnings, replaced, qualifiers, inactiveResults: savedList.filter((_, pos) => inactive.has(pos)) };
  }

  /** Compatibility accessor for callers using a static stage view. */
  function checkShippedResults(view) {
    return { kept: new Map(view.shippedResults), warnings: view.warnings };
  }

  // The playoff engine loads after this module in the browser; resolve it when needed.
  const bracketEngine = () => (typeof module === "object" && module.exports ? require("./playoffs.js") : engine);

  return { STAGE_SIZE, STAGE_MATCHES, validateEvent, stageView, officialStageView, resolveEvent, majorTeamDirectory, effectiveAdjusts, isLocked, cardMode, editsByDefault, resultsUpTo, trendPointKey, planTrend, stageStatus, checkShippedResults };
});
