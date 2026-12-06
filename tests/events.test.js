"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../js/engine.js");
const events = require("../js/events.js");

const keys = Array.from({ length: 20 }, (_, i) => "t" + i);
const teams = Object.fromEntries(keys.map((k, i) => [k, { name: "Team " + i, logo: "", adjust: i === 3 ? 25 : 0 }]));
const ratings = (list) => ({ asOf: { vrs: "2026-11-02", hltv: "2026-11-23" }, values: Object.fromEntries(list.map((k, i) => [k, { vrs: 1800 - i * 20, hltv: 400 - i * 15 }])) });
const seeds16 = keys.slice(0, 16);

function makeEvent(overrides = {}) {
  return {
    id: "test-major", name: "Test Major", teams,
    stages: [
      { id: "stage-1", label: "Stage 1", startDate: "2026-11-24", type: "swiss", seeds: seeds16, ratings: ratings(seeds16),
        cards: [{ name: "Card A", threeZero: ["t0", "t1"], advance: ["t2", "t3", "t4", "t5", "t6", "t7"], zeroThree: ["t14", "t15"] }] },
      { id: "stage-3", label: "Stage 3", type: "swiss", series: "all-bo3", seeds: null },
      { id: "playoffs", label: "Playoffs", type: "playoffs", seeds: keys.slice(0, 8), ratings: ratings(keys.slice(0, 8)) },
    ],
    ...overrides,
  };
}
const withStage = (patch) => { const e = makeEvent(); e.stages[0] = { ...e.stages[0], ...patch }; return e; };

test("directory uses only verified published cells and lineups, including when model ratings are unavailable", () => {
  const event = withStage({ ratings: undefined });
  const baseline = events.resolveEvent(event);
  const source = { label: "Dated source", url: "https://example.org/source" };
  const edition = { asOf: "2026-11-02", source, entries: {
    t0: { rank: 18, points: 800 }, t1: { rank: 0, points: 900 }, t2: { rank: 10, points: Infinity },
    t3: { points: 950 }, t999: { rank: 1, points: 2000 },
  } };
  const players = ["One", "Two", "Three", "Four", "Five"].map((name) => ({ name }));
  event.majorRankings = { vrs: edition, hltv: { ...edition, source: { ...source, url: "javascript:alert(1)" } } };
  event.majorRoster = { t0: { asOf: "2026-11-23", sources: [source], players,
    corrections: [{ asOf: "2026-11-24", stage: "stage-1", sources: [source],
      players: [...players.slice(0, 4), { name: "Reserve", standIn: true, replaces: "Five" }] }] },
  t1: { asOf: "2026-11-31", sources: [source], players }, t2: { asOf: "2026-11-23", sources: [source], players: players.slice(1) } };
  assert.deepEqual(events.resolveEvent(event), baseline);
  const stage = events.resolveEvent(event).get("stage-1");
  assert.equal(stage.ratingReady, false);
  const { rows, editions, pending } = events.majorTeamDirectory(event, stage.keys);
  assert.equal(pending, false);
  assert.deepEqual(editions, { vrs: { asOf: edition.asOf, source }, hltv: null });
  assert.deepEqual(rows.slice(0, 4).map(({ key, vrs }) => [key, vrs]), [
    ["t2", { rank: 10, points: null }], ["t0", { rank: 18, points: 800 }],
    ["t3", { rank: null, points: 950 }], ["t1", { rank: null, points: 900 }],
  ]);
  assert.deepEqual(rows[1].hltv, { rank: null, points: null });
  assert.deepEqual(rows[1].roster.corrections[0].players[4], { name: "Reserve", standIn: true, replaces: "Five" });
  assert.equal(rows[0].roster, null);
  assert.equal(rows[3].roster, null);
  assert.deepEqual(stage.keys, seeds16);
  assert.equal(events.majorTeamDirectory(event, null).pending, true);
  assert.equal(events.majorTeamDirectory(event, null, { all: true }).rows.length, keys.length);
});

test("a valid event loads and converts a stage to seed-ordered indices", () => {
  const event = events.validateEvent(makeEvent());
  const view = events.stageView(event, "stage-1");
  assert.equal(view.teams.length, 16);
  assert.equal(view.teams[0].key, "t0");
  assert.equal(view.teams[3].adjust, 25);
  assert.equal(view.teams[5].vrs, 1700);
  assert.equal(view.series, "deciders-bo3");
  assert.deepEqual(view.cards[0].slots, [[0, 1], [2, 3, 4, 5, 6, 7], [14, 15]]);
  assert.equal(events.stageView(event, "stage-3").teams, null);
  assert.equal(events.stageView(event, "stage-3").series, "all-bo3");
  assert.equal(events.stageView(event, "playoffs").teams.length, 8);
  assert.throws(() => events.stageView(event, "stage-9"), /no stage "stage-9"/);
});

test("validation errors name the stage and the problem", () => {
  assert.throws(() => events.validateEvent(withStage({ seeds: seeds16.slice(0, 15) })), /stage "stage-1" must list 16 teams, found 15/);
  assert.throws(() => events.validateEvent(withStage({ seeds: [...seeds16.slice(0, 15), "nope"] })), /unknown team "nope"/);
  assert.throws(() => events.validateEvent(withStage({ seeds: [...seeds16.slice(0, 15), "t0"] })), /lists team "t0" twice/);
  assert.throws(() => events.validateEvent(withStage({ type: "groups" })), /unknown type "groups"/);
  assert.throws(() => events.validateEvent(withStage({ series: "bo9" })), /unknown series rule "bo9"/);
  assert.throws(() => events.validateEvent(withStage({ results: {} })), /results must be an array/);
  const dup = makeEvent(); dup.stages[1].id = "stage-1";
  assert.throws(() => events.validateEvent(dup), /duplicate or missing stage id/);
  const pl = makeEvent(); pl.stages[2].seeds = keys.slice(0, 7);
  assert.throws(() => events.validateEvent(pl), /stage "playoffs" must list 8 teams, found 7/);
});

test("stage status is derived from teams and result count", () => {
  const event = makeEvent();
  const s1 = events.stageView(event, "stage-1"), s3 = events.stageView(event, "stage-3"), po = events.stageView(event, "playoffs");
  assert.equal(events.stageStatus(s3, 0), "unset");
  assert.equal(events.stageStatus(s1, 0), "upcoming");
  assert.equal(events.stageStatus(s1, 12), "live");
  assert.equal(events.stageStatus(s1, 33), "finished");
  assert.equal(events.stageStatus(po, 6), "live");
  assert.equal(events.stageStatus(po, 7), "finished");
});

test("shipped results are converted and checked against the pairing rules", () => {
  // Round 1 is seed i vs i+8; favourites win.
  const r1 = Array.from({ length: 8 }, (_, i) => ({ round: 1, a: keys[i], b: keys[i + 8], winner: keys[i] }));
  let view = events.stageView(events.validateEvent(withStage({ results: r1 })), "stage-1");
  assert.equal(view.results.size, 8);
  assert.equal(view.results.get(engine.matchKey(1, 0, 8)), 0);
  let check = events.checkShippedResults(view);
  assert.equal(check.kept.size, 8);
  assert.deepEqual(check.warnings, []);

  // Seed 1 vs seed 2 in round 1 is not a valid pairing.
  const bad = [...r1.slice(1), { round: 1, a: "t0", b: "t1", winner: "t0" }];
  view = events.stageView(events.validateEvent(withStage({ results: bad })), "stage-1");
  check = events.checkShippedResults(view);
  assert.equal(check.warnings.length, 1);
  assert.deepEqual(check.warnings[0], { code: "badResult", values: { round: 1, a: "Team 0", b: "Team 1", winner: "Team 0", playoffs: false } });
  assert.equal(check.kept.size, 7);
});

test("the Singapore event file is valid and Stage 2 keeps its seeds, ratings and cards", () => {
  global.self = global;
  self.MajorEvents = [];
  delete require.cache[require.resolve("../events/singapore-2026.js")];
  require("../events/singapore-2026.js");
  const event = events.validateEvent(self.MajorEvents[0]);
  assert.deepEqual(event.stages.map((s) => s.id), ["stage-1", "stage-2", "stage-3", "playoffs"]);
  assert.deepEqual(event.stages.map((s) => s.type), ["swiss", "swiss", "swiss", "playoffs"]);
  const s2 = events.stageView(event, "stage-2");
  assert.equal(s2.teams.length, 16);
  assert.equal(s2.teams[0].name, "FUT");
  assert.equal(s2.teams[4].name, "NAVI");
  assert.equal(s2.teams[4].vrs, 1764);
  assert.equal(s2.teams[15].name, "100 Thieves");
  const allTeams = Object.entries(event.teams).map(([key, team]) => ({ key, ...team }));
  assert.deepEqual(events.effectiveAdjusts(allTeams, {}, {}), allTeams.map(() => 0),
    "all Singapore teams start with zero Elo adjustment when no saved adjustments apply");
  assert.equal(s2.cards.length, 2);
  assert.ok(s2.cards.every((c) => c.slots.flat().every((t) => t >= 0)));
  assert.equal(events.stageStatus(events.stageView(event, "stage-3"), 0), "upcoming");
});

test("the README example event passes the loader", () => {
  const readme = require("fs").readFileSync(require("path").join(__dirname, "..", "README.md"), "utf8");
  const block = readme.split("## Add a new Major")[1].match(/```js\n([\s\S]*?)```/)[1];
  global.self = global;
  self.MajorEvents = [];
  new Function(block)();
  const event = events.validateEvent(self.MajorEvents[0]);
  const view = events.stageView(event, "stage-3");
  assert.equal(view.series, "all-bo3");
  assert.equal(view.teams.length, 16);
  assert.equal(view.ratingReady, true);
  assert.deepEqual(events.resolveEvent(event).get("stage-3"), view);
  assert.equal(events.checkShippedResults(view).warnings.length, 0);
  assert.equal(events.stageStatus(view, view.results.size), "live");
});

test("manual adjustments: event-wide values reach every stage, overrides stay in their stage", () => {
  const event = makeEvent();
  const s1 = events.stageView(event, "stage-1").teams, po = events.stageView(event, "playoffs").teams;
  const eventAdjusts = { t0: -30, t5: 40 };
  const s1Overrides = { t0: 15 };
  const a1 = events.effectiveAdjusts(s1, eventAdjusts, s1Overrides);
  const ap = events.effectiveAdjusts(po, eventAdjusts, {});
  assert.equal(a1[0], 15, "stage override wins");
  assert.equal(ap[0], -30, "override does not leak into another stage");
  assert.equal(a1[5], 40);
  assert.equal(ap[5], 40, "event-wide value applies in every stage");
  assert.equal(a1[3], 25, "event file default when nothing is set");
  assert.equal(events.effectiveAdjusts(s1, { t3: 0 }, {})[3], 0, "an explicit 0 replaces the file default");
});

test("enabled form supplies a stage default that manual Elo can replace or clear", () => {
  const team = [{ key: "fut", adjust: 5 }];
  const form = { fut: { elo: 39 } };
  assert.deepEqual(events.effectiveAdjusts(team, { fut: 10 }, {}, form), [39]);
  assert.deepEqual(events.effectiveAdjusts(team, { fut: 10 }, { fut: 30 }, form), [30]);
  assert.deepEqual(events.effectiveAdjusts(team, { fut: 10 }, { fut: 0 }, form), [0]);
  assert.deepEqual(events.effectiveAdjusts(team, { fut: 10 }, {}), [10]);
});

test("Singapore Stage 1: every real pairing matches our pairing rules, round by round", () => {
  global.self = global;
  self.MajorEvents = [];
  delete require.cache[require.resolve("../events/singapore-2026.js")];
  require("../events/singapore-2026.js");
  const view = events.officialStageView(events.validateEvent(self.MajorEvents[0]), "stage-1");
  assert.equal(view.results.size, 33);
  // Play the stage with every real result fixed; the engine pairs each round from the real results so far.
  const trace = [];
  const flat = view.teams.map(() => view.teams.map(() => 0.5));
  const res = engine.playSwiss(flat, () => 0.5, { trace, fixed: view.results, series: view.series });
  for (let round = 1; round <= 5; round++) {
    const engineKeys = trace.filter((t) => t.round === round).map((t) => t.key).sort();
    const realKeys = [...view.results.keys()].filter((k) => k.startsWith(round + ":")).sort();
    assert.deepEqual(engineKeys, realKeys, `round ${round} pairings`);
  }
  assert.ok(trace.every((t) => t.fixed), "every simulated match is a real result");
  const finish = Object.fromEntries(view.teams.map((t, i) => [t.name, engine.FINISHES[res.finish[i]]]));
  assert.equal(finish.NIP, "3–0"); assert.equal(finish.FlyQuest, "3–0");
  assert.equal(finish.Liquid, "3–1"); assert.equal(finish.PARIVISION, "3–1"); assert.equal(finish["Eternal Fire"], "3–1");
  assert.equal(finish["BC.Game"], "0–3"); assert.equal(finish.DENDELE, "0–3");
});

test("shipped playoff results are checked against the bracket", () => {
  const e = makeEvent();
  e.stages[2] = { ...e.stages[2], results: [{ round: 1, a: "t0", b: "t7", winner: "t7" }, { round: 2, a: "t0", b: "t3", winner: "t0" }] };
  const view = events.stageView(events.validateEvent(e), "playoffs");
  const check = events.checkShippedResults(view);
  assert.equal(check.kept.size, 1);
  assert.equal(check.warnings.length, 1);
  assert.deepEqual(check.warnings[0], { code: "badResult", values: { round: 2, a: "Team 0", b: "Team 3", winner: "Team 0", playoffs: true } });
});

test("unusable rating snapshots disable only the model, for static and resolved views", () => {
  const incomplete = ratings(seeds16.slice(0, 15));
  const invalidPoints = ratings(seeds16);
  invalidPoints.values.t0.hltv = Infinity;
  const invalidRatings = [
    { ratings: undefined }, { ratings: incomplete }, { ratings: invalidPoints }, { startDate: undefined },
    { startDate: "2026-11-23" }, { startDate: "2026-11-22" }, { startDate: "2026-11-31" },
    ...[undefined, "2026-2-02", "2026-02-30", "2026-11-23T00:00:00Z"].map((date) => ({
      ratings: { ...ratings(seeds16), asOf: { vrs: date, hltv: "2026-11-23" } },
    })),
  ];
  const result = { round: 1, a: "t0", b: "t8", winner: "t0" };
  for (const [patch, ready] of [[{}, true], ...invalidRatings.map((invalid) => [invalid, false])]) {
    const event = events.validateEvent(withStage({ ...patch, results: [result] }));
    const legacy = events.stageView(event, "stage-1");
    const resolved = events.resolveEvent(event).get("stage-1");
    assert.deepEqual(resolved, legacy);
    assert.equal(resolved.ratingReady, ready, JSON.stringify(patch));
    assert.deepEqual(resolved.keys, seeds16);
    assert.equal(resolved.results.get(engine.matchKey(1, 0, 8)), 0);
    assert.equal(resolved.warnings.length, 0);
    if (!ready) assert.ok(resolved.teams.every((t) => t.vrs === null && t.hltv === null));
  }
});

test("Singapore Teams and the model share published stage editions", () => {

  global.self = global;
  self.MajorEvents = [];
  delete require.cache[require.resolve("../events/singapore-2026.js")];
  require("../events/singapore-2026.js");
  const sg = events.validateEvent(self.MajorEvents[0]);
  const expectedDates = {
    "stage-1": { vrs: "2026-11-23", hltv: "2026-11-23" },
    "stage-2": { vrs: "2026-11-27", hltv: "2026-11-23" },
    "stage-3": { vrs: "2026-12-01", hltv: "2026-11-30" },
    "playoffs": { vrs: "2026-12-06", hltv: "2026-11-30" },
  };
  for (const [stageId, dates] of Object.entries(expectedDates)) {
    const stage = events.resolveEvent(sg).get(stageId);
    assert.equal(stage.ratingReady, true);
    assert.deepEqual(stage.ratingsAsOf, dates);
    const directory = events.majorTeamDirectory(sg, stage.keys, { stageId });
    const all = events.majorTeamDirectory(sg, stage.keys, { stageId, all: true });
    assert.deepEqual(directory.editions, all.editions);
    assert.deepEqual(directory.rows, all.rows.filter(({ key }) => stage.keys.includes(key)));
    assert.equal(all.rows.length, 32);
    assert.ok(all.rows.every(({ roster }) => roster?.players.length === 5));
    assert.equal(all.rows.flatMap(({ roster }) => roster.players).filter(({ standIn }) => standIn).length, 5);
    for (const team of stage.teams) {
      const row = directory.rows.find(({ key }) => key === team.key);
      assert.equal(row.vrs.points, team.vrs);
      assert.equal(row.hltv.points, team.hltv);
    }
  }
  const stage = events.resolveEvent(sg).get("stage-3");
  const furia = stage.teams.find(({ key }) => key === "furia");
  assert.equal(furia.vrs, 1938);
  assert.equal(furia.hltv, 1000);
  const { buildModel } = require("../js/model.js");
  const { trace } = engine.runScenario(buildModel(stage.teams).prob, { series: stage.series });
  assert.equal(trace.length, 33);
  assert.ok(trace.every(({ bo }) => bo === 3));
});

test("picks lock at the first result or once the start day has passed; card modes follow", () => {
  const view = { startDate: "2026-11-28" };
  assert.equal(events.isLocked(view, 0, "2026-11-27"), false);
  assert.equal(events.isLocked(view, 0, "2026-11-28"), false, "the start day itself is still open until a result exists");
  assert.equal(events.isLocked(view, 0, "2026-11-29"), true);
  assert.equal(events.isLocked(view, 1, "2026-11-20"), true);
  assert.equal(events.cardMode(false, 0, true), "build");
  assert.equal(events.cardMode(true, 0, true), "build", "editing at Picks lock needs no locked note");
  assert.equal(events.cardMode(true, 3, true), "edit");
  assert.equal(events.cardMode(false, 0, false), "tracking", "a full card can be collapsed before the lock too");
  assert.equal(events.cardMode(true, 3, false), "tracking");
  assert.equal(events.editsByDefault(false, true), true);
  assert.equal(events.editsByDefault(false, false), false, "complete cards open as tickets");
  assert.equal(events.editsByDefault(true, true), false, "locked stages open as tickets");
});

test("trend planning: only points whose settings or fixed results changed are recomputed", () => {
  const results = new Map([["1:0:8", 0], ["1:1:9", 1], ["2:0:1", 0]]);
  assert.deepEqual([...events.resultsUpTo(results, 1).keys()], ["1:0:8", "1:1:9"]);
  assert.equal(events.resultsUpTo(results, 0).size, 0);
  const k = (r) => events.trendPointKey("S", results, r);
  assert.notEqual(k(0), k(1));
  assert.deepEqual(events.planTrend(new Map(), "S", results, 2), [0, 1, 2]);
  const cached = new Map([[0, k(0)], [1, k(1)], [2, k(2)]]);
  assert.deepEqual(events.planTrend(cached, "S", results, 2), []);
  // A new round-2 result only invalidates points 2+.
  const more = new Map(results); more.set("2:2:3", 3);
  assert.deepEqual(events.planTrend(cached, "S", more, 3), [2, 3]);
  // Changing a setting invalidates everything.
  assert.deepEqual(events.planTrend(cached, "S2", results, 2), [0, 1, 2]);
});

test("stage labels may be given per language", () => {
  const e = makeEvent();
  e.stages[2] = { ...e.stages[2], label: { en: "Playoffs", "pt-BR": "Mata-mata" } };
  const view = events.stageView(events.validateEvent(e), "playoffs");
  assert.deepEqual(view.label, { en: "Playoffs", "pt-BR": "Mata-mata" });
  assert.equal(require("../js/i18n.js").pick(view.label, "pt-BR"), "Mata-mata");
});
