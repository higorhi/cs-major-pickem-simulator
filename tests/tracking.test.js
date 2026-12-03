"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { matchKey, runScenario, seriesProb } = require("../js/engine.js");
const picks = require("../js/picks.js");
const playoffs = require("../js/playoffs.js");
const events = require("../js/events.js");
const { trackingEndpoints, pickDecisions, swissWatchForecast } = require("../js/tracking.js");

test("Swiss consensus counts complete cards separately and omission is not a split", () => {
  const slots = [[0, 1], [2, 3, 4, 5, 6, 7], [8, 9]];
  const partial = { slots: [[-1, 1], ...slots.slice(1)] };
  assert.equal(picks.swissConsensus([partial]).total, 0);
  const { total, categories } = picks.swissConsensus([{ slots }, partial, { slots }]);
  assert.equal(total, 2);
  assert.deepEqual(categories[0].get(0), [0, 2]);
  assert.equal(categories[0].has(10), false);
  assert.equal(picks.splitPick(categories, (a, b) => a - b), null);
});

test("Swiss split prioritizes the second bucket, then total picks, then team order", () => {
  const categories = [new Map([[0, [0, 1, 2]], [1, [0, 1]], [2, [0, 1]]]),
    new Map([[0, [3]], [1, [2, 3]], [2, [2, 3]]]), new Map()];
  assert.deepEqual(picks.splitPick(categories, (a, b) => b - a)?.counts, [2, 2, 0]);
  assert.equal(picks.splitPick(categories, (a, b) => b - a)?.team, 2);
  categories[2].set(1, [4]);
  assert.equal(picks.splitPick(categories, (a, b) => b - a)?.team, 1);
});

const result = (round, a, b, winner) => [matchKey(round, a, b), winner];
const rounds = (...ns) => new Map(ns.map((n) => result(n, 0, 1, 0)));
const select = (point, overrides = {}) => trackingEndpoints({
  range: null, point, completed: 4, replay: point, results: rounds(1, 2, 3, 4, 5), ...overrides,
});

test("default jumps use the preceding point; lock hides all results and has no baseline", () => {
  assert.deepEqual(select(0), { baseRound: null, endRound: 0, live: false, baseline: null, destination: new Map() });
  assert.deepEqual(select(4), { baseRound: 3, endRound: 4, live: false, baseline: rounds(1, 2, 3), destination: rounds(1, 2, 3, 4) });
  assert.deepEqual(select(2).baseline, rounds(1));
});

test("explicit ranges are chronological completed snapshots, even at the latest reached point", () => {
  const expected = { baseRound: 2, endRound: 4, live: false, baseline: rounds(1, 2), destination: rounds(1, 2, 3, 4) };
  assert.deepEqual(select(4, { range: [4, 2], replay: null }), expected);
  assert.deepEqual(select(4, { range: [2, 4], replay: null }), expected);
  assert.deepEqual(select(4, { range: [4, 5] }), select(4));
  assert.deepEqual(select(4, { range: [4, 4] }), select(4));
});

test("Live has no baseline before play, mid-round, or at a completed point", () => {
  assert.deepEqual(select(0, { completed: 0, replay: null, results: new Map() }), {
    baseRound: null, endRound: 0, live: true, baseline: null, destination: new Map(),
  });
  assert.deepEqual(select(0, { completed: 0, replay: null, results: rounds(1) }), {
    baseRound: null, endRound: 1, live: true, baseline: null, destination: rounds(1),
  });
  assert.deepEqual(select(4, { replay: null }), {
    baseRound: null, endRound: 5, live: true, baseline: null, destination: rounds(1, 2, 3, 4, 5),
  });
  assert.deepEqual(select(4, { replay: null, results: rounds(1, 2, 3, 4) }), {
    baseRound: null, endRound: 4, live: true, baseline: null, destination: rounds(1, 2, 3, 4),
  });
});

const open = { status: "open", round: null };
const hit = (round) => ({ status: "correct", round });
const miss = (round) => ({ status: "wrong", round });

test("Swiss decisions use the first decisive win or loss, in the original slot order", () => {
  const card = { slots: [[0, 1, -1], [2, 3, 4, 8], [5, 6]] };
  const records = ["WL", "WWW", "WLWW", "LWLWL", "WWW", "W", "LLL"];
  const results = new Map(records.flatMap((record, team) => [...record].map((outcome, i) =>
    result(i + 1, team, i + 9, outcome === "W" ? team : i + 9))).reverse());
  assert.deepEqual(pickDecisions(card, results), [
    [miss(2), hit(3), open], [hit(4), miss(5), miss(3), open], [miss(1), hit(3)],
  ]);
  const { destination } = select(1, { results });
  assert.deepEqual(pickDecisions(card, destination), [[open, open, open], [open, open, open, open], [miss(1), open]]);
});

test("playoff picks can miss before their picked round; previous hits survive later losses", () => {
  const card = { picks: [0, 3, 1, -1, 3, 1, 0] };
  const results = new Map([result(3, 1, 3, 3), result(2, 1, 2, 1), result(2, 3, 7, 3),
    result(1, 0, 7, 7), result(1, 3, 4, 3), result(1, 1, 6, 1), result(1, 2, 5, 2)]);
  assert.deepEqual(pickDecisions(card, results), [miss(1), hit(1), hit(1), open, hit(2), hit(2), miss(1)]);
  assert.deepEqual(pickDecisions({ picks: [7, 3, 1, 2, 3, 1, 3] }, results).at(-1), hit(3));
  assert.deepEqual(pickDecisions(card, select(1, { completed: 3, results }).destination),
    [miss(1), hit(1), hit(1), open, open, open, miss(1)]);
});

// Exercise the browser UMD and actual core cache with a deterministic sweep and controllable timers.
function testApp() {
  const completed = 2;
  let range = null, page = "picks", nextTimer = 0;
  const timers = new Map(), sims = [], paints = [], applied = [], nodes = new Map();
  const S = {
    ...events, ...picks, ...playoffs, createStore: () => ({}), isLocked: () => true,
    buildModel: (_, settings) => ({ prob: settings.vrsWeight }), mulberry32: (seed) => seed,
    simulateBatch: (weight, count, seed, codes, offset, { fixed }) => {
      sims.push({ weight, seed, fixed: fixed.size });
      for (let i = offset; i < offset + count; i++) {
        codes[2 * i] = fixed.size || weight === 0 ? 0 : 3;
        codes[2 * i + 1] = fixed.size && weight === 1 ? 0 : 3;
      }
    },
    tally: () => [],
  };
  const window = {
    MajorSim: S, MajorI18n: { t: (key, values) => key === "status.bracketProgress" ? `${values.done} / ${values.total}` : "",
          fmtInt: String, fmtPct: (fraction) => `${Math.round(fraction * 100)}%` },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  };
  const document = {
    addEventListener() {}, body: { classList: { add() {}, remove() {} } },
    querySelector: () => ({ dataset: { tab: page } }),
    querySelectorAll: () => [],
    getElementById: (id) => {
      if (!nodes.has(id)) nodes.set(id, { style: {} });
      return nodes.get(id);
    },
  };
  const sandbox = {
    self: window, window, document, Map, performance, console,
    setTimeout: (fn, delay = 0) => { timers.set(++nextTimer, { fn, delay }); return nextTimer; },
    clearTimeout: (id) => timers.delete(id),
  };
  for (const file of ["tracking.js", "app/core.js", "app/pickem.js", "app/pickem-playoffs.js", "app/trend.js"]) {
    runInNewContext(readFileSync(`${__dirname}/../js/${file}`, "utf8"), sandbox, { filename: file });
  }
  const App = window.App;
  const { state } = App;
  Object.assign(state, { event: { id: "test" }, stage: { id: "stage", type: "swiss", teams: [{}, {}] },
    teams: [{}, {}], results: rounds(1, 2, 3), replay: 0, editing: { stage: false } });
  state.many.count = 1;
  Object.assign(App, {
    completeRounds: () => completed, viewingPoint: () => state.replay ?? completed,
    timelinePointLabel: (round) => `Point ${round}`,
    seriesRule: () => null,
    renderPickem: () => paints.push(App.trackingContext()),
    renderMany: () => applied.push(state.many.data.key),
  });
  async function step(delay = 0) {
    const timer = [...timers].find(([, task]) => task.delay === delay);
    if (!timer) return false;
    timers.delete(timer[0]);
    timer[1].fn();
    await new Promise(setImmediate);
    return true;
  }
  async function drain() {
    for (let i = 0; i < 100; i++) { if (!(await step())) return; }
    assert.fail("simulation did not settle");
  }
  return { App, state, sims, paints, applied, step, drain, nodes,
    setRange: (value) => { range = value; App.timelineRange = () => range; }, setPage: (value) => { page = value; } };
}

test("trend history separates a partial Live cut from completed snapshots during replay", async () => {
  const { App, state, sims, drain, setRange } = testApp();
  state.replay = 2;
  setRange([0, 2]);
  const { points, viewing } = App.trendTimeline();
  assert.equal(viewing, "2");
  assert.deepEqual(Array.from(points, ({ key, fixed }) => [key, [...fixed.keys()]]), [
    ["0", []], ["1", [...rounds(1).keys()]], ["2", [...rounds(1, 2).keys()]], ["live", [...state.results.keys()]],
  ]);
  const schedule = App.scheduleTrend();
  await drain();
  await schedule;
  assert.deepEqual(sims.map(({ fixed }) => fixed), [0, 1, 2, 3].flatMap((n) => Array(App.SWEEP.length).fill(n)));
  assert.ok(points.every(({ fixed }) => App.cachedRun(fixed)));
  state.replay = null;
  setRange(null);
  assert.equal(App.trendTimeline().viewing, "live");
  state.results = rounds(1, 2);
  const boundary = App.trendTimeline();
  assert.equal(boundary.points.length, 3);
  assert.equal(boundary.viewing, "2");
});

test("the trend scheduler drops superseded work even when the replay cut is unchanged", async () => {
  const { App, state, drain } = testApp();
  const oldLive = new Map(state.results), oldViewKey = App.sweepKey();
  const obsolete = App.scheduleTrend();
  state.results.set(matchKey(3, 0, 1), 1);
  assert.equal(App.sweepKey(), oldViewKey);
  await drain();
  await obsolete;
  assert.ok(App.cachedRun(new Map()));
  assert.equal(App.cachedRun(rounds(1)), null);
  assert.equal(App.cachedRun(oldLive), null);

  const previousSettings = App.scheduleTrend();
  state.many.seed++;
  await drain();
  await previousSettings;
  assert.equal(App.cachedRun(rounds(1)), null);
  const current = App.scheduleTrend();
  assert.equal(App.cachedRun(state.results), null);
  await drain();
  await current;
  assert.ok(App.cachedRun(state.results));
  assert.equal(App.cachedRun(oldLive), null);
});

test("shared history scores every complete Swiss card even when no card markup is mounted", () => {
  const { App, state } = testApp();
  state.cards = [
    { name: "First", slots: [[0, 1], [2, 3, 4, 5, 6, 7], [8, 9]] },
    { name: "Incomplete", slots: [[0, 1], [], []] },
    { name: "Friend", slots: [[0, 1], [2, 3, 4, 5, 6, 7], [10, 11]] },
  ];
  state.target = 10;
  state.activeCard = 1;
  const perfect = { count: 1, codes: Uint8Array.of(0, 0, 1, 1, 1, 2, 2, 2, 5, 5, 3, 3, 3, 4, 4, 4) };
  const otherView = { count: 1, codes: Uint8Array.of(0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 5, 5, 3, 4, 4, 4) };
  const lock = { cache: new Map(), pooled: perfect, runs: [otherView] };
  App.cachedRun = (fixed) => fixed.size ? null : lock;
  let chart;
  App.renderProbabilityHistory = (data) => { chart = data; };
  App.renderTrend();
  assert.deepEqual([...chart.series.keys()], [0, 2]);
  assert.deepEqual(Array.from(chart.series.values(), ({ name, color, values }) => [name, color, ...values]), [
    ["First", App.CARD_COLORS[0], 1, null, null, null], ["Friend", App.CARD_COLORS[2], 0, null, null, null],
  ]);
  state.target = 8;
  App.renderTrend();
  assert.equal(chart.series.get(2).values[0], 1);
  state.target = 10;
  state.many.view = 0;
  App.renderTrend();
  assert.equal(chart.series.get(0).values[0], 0);
  assert.equal(chart.series.get(2).values[0], 1);
  state.cards[0] = { name: "Renamed", slots: state.cards[2].slots };
  App.renderTrend();
  assert.equal(chart.series.get(0).name, "Renamed");
  assert.equal(chart.series.get(0).values[0], 1);
  state.cards.pop();
  App.renderTrend();
  assert.equal(chart, null);
});

test("playoff history uses the joint probability of all goals, not the champion odds", () => {
  const { App, state } = testApp();
  state.stage.type = "playoffs";
  state.cards = [
    { name: "All goals", picks: playoffs.decodeBracket(0) },
    { name: "Champion only", picks: [0, 4, 6, 5, 0, 6, 0] },
  ];
  const run = { cache: new Map(), pooled: { count: 1, codes: Uint8Array.of(3, 2, 1, 1, 0, 0, 0, 0) } };
  App.cachedRun = () => run;
  let chart;
  App.renderProbabilityHistory = (data) => { chart = data; };
  App.renderTrend();
  assert.equal(App.playoffForecast(state.cards[1], run).champ, 1);
  assert.equal(chart.series.get(0).values[0], 1);
  assert.equal(chart.series.get(1).values[0], 0);
});

test("Live requests just the destination sweep and includes the partial round", async () => {
  const { App, state, sims, paints, drain } = testApp();
  state.replay = null;
  const pending = App.trackingContext();
  assert.equal(pending.baseline, null);
  assert.equal(pending.baselineRun, null);
  assert.deepEqual(pending.destination, state.results);
  await drain();
  assert.equal(paints.length, 1);
  assert.equal(paints[0].baselineRun, null);
  assert.ok(paints[0].destinationRun);
  assert.deepEqual(sims.map(({ fixed }) => fixed), Array(App.SWEEP.length).fill(3));
});

test("tracking requests exact endpoint sweeps and reuses them across targets and odds views", async () => {
  const { App, state, sims, paints, drain, setRange } = testApp();
  state.replay = null;
  setRange([1, 0]);
  state.many.data = { pooled: { stale: true } };
  const pending = App.trackingContext();
  assert.equal(pending.baselineRun, null);
  assert.equal(pending.destinationRun, null);
  assert.deepEqual(pending.destination, rounds(1));
  App.trackingContext(); // already subscribed to both jobs
  const shared = App.getRun(rounds(1));
  await drain();
  const context = App.trackingContext();
  assert.equal(context.destinationRun, await shared);
  assert.equal(context.baselineRun, App.cachedRun(new Map()));
  assert.ok(context.destinationRun.cache instanceof Map);
  assert.equal(context.destinationRun.runs.length, App.SWEEP.length);
  assert.equal(paints.length, 2);
  assert.ok(paints.some((paint) => paint.destinationRun && !paint.baselineRun));
  assert.deepEqual(sims.map(({ fixed }) => fixed).sort(), [0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
  const odds = (run) => {
    const { codes, count } = state.many.view === "avg" ? run.pooled : run.runs[state.many.view];
    return picks.cardStats(picks.hitDistribution(codes, 2, count, [[0, 0], [1, 0]]), count, state.target).pAtLeast;
  };
  const both = () => {
    const next = App.trackingContext();
    assert.equal(next.identity, context.identity);
    assert.equal(next.baselineRun, context.baselineRun);
    assert.equal(next.destinationRun, context.destinationRun);
    return [odds(next.baselineRun), odds(next.destinationRun)];
  };
  state.target = 1;
  assert.deepEqual(both(), [0.2, 1]);
  state.target = 2;
  assert.deepEqual(both(), [0, 0.2]);
  state.many.view = 4;
  assert.deepEqual(both(), [0, 1]);
  assert.equal(sims.length, 2 * App.SWEEP.length);
});

test("rapid navigation does not paint superseded comparisons and reuses jobs when returning", async () => {
  const { App, paints, drain, setRange, state } = testApp();
  const lock = App.trackingContext();
  setRange([0, 2]);
  const comparison = App.trackingContext();
  assert.notEqual(comparison.identity, lock.identity);
  setRange([1, 2]);
  App.trackingContext();
  setRange(null);
  assert.equal(App.trackingContext().identity, lock.identity);
  await drain();
  assert.deepEqual(paints.map(({ identity }) => identity), [lock.identity]);
  setRange([0, 2]);
  assert.equal(App.trackingContext().destinationRun, App.cachedRun(rounds(1, 2)));
  state.replay = null;
  setRange(null);
  const live = App.trackingContext();
  assert.equal(live.baseRound, null);
  assert.equal(live.baselineRun, null);
  assert.equal(live.endRound, 3);
  assert.notEqual(live.identity, comparison.identity);
  await drain();
  assert.equal(paints.at(-1).identity, live.identity);
});

test("late tracking runs do not paint after an unrendered change or outside My picks", async () => {
  const { App, state, sims, paints, drain, setPage } = testApp();
  App.trackingContext();
  state.replay = 1; // change endpoints without another call to trackingContext
  await drain();
  assert.equal(paints.length, 0);
  assert.ok(App.cachedRun(new Map()));
  App.trackingContext();
  state.many.seed++;
  await drain();
  assert.equal(paints.length, 0);
  assert.equal(App.cachedRun(rounds(1)), null);
  setPage("odds");
  const before = sims.length;
  App.trackingContext();
  await drain();
  assert.equal(sims.length, before);
  setPage("picks");
  App.trackingContext();
  setPage("odds");
  await drain();
  assert.equal(paints.length, 0);
  assert.ok(App.cachedRun(rounds(1)));
});

test("corrected results change tracking identity without changing timeline rounds", async () => {
  const { App, state, paints, drain } = testApp();
  state.replay = 1;
  const before = App.trackingContext();
  state.results.set(matchKey(1, 0, 1), 1);
  await drain();
  assert.equal(paints.length, 0);
  assert.ok(App.cachedRun(before.destination));
  const after = App.trackingContext();
  assert.equal(before.endRound, after.endRound);
  assert.notEqual(before.identity, after.identity);
  assert.equal(after.destinationRun, null);
  await drain();
  assert.deepEqual(paints.map(({ identity }) => identity), [after.identity]);
  assert.ok(paints[0].destinationRun);
});

test("decided tiles keep their result in Live but only outlined in the selected period", () => {
  const App = {
    state: { stage: { type: "swiss" }, teams: [{ name: "A" }] },
    t: (key, { n, round } = {}) => ({ "tracking.roundShort": `R${n}`, "round.n": `Round ${n}`,
      "tracking.decidedHit": `Hit decided in ${round}`, "tracking.decidedMiss": `Miss decided in ${round}` })[key] ?? key,
    pct: (p) => `${p * 100}%`, esc: String, teamLogo: () => "", modelReady: () => true,
    scoresHTML: () => '<span class="tscores"></span>',
  };
  runInNewContext(readFileSync(`${__dirname}/../js/app/pickem.js`, "utf8"), { window: { App } });
  function element() {
    const classes = new Set(), attrs = new Map(), styles = new Map();
    return { classes, classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) },
      style: { getPropertyValue: (name) => styles.get(name), setProperty: (name, value) => styles.set(name, value) },
      getAttribute: (name) => attrs.get(name), setAttribute: (name, value) => attrs.set(name, value) };
  }
  const tile = element(), marker = element(), prob = element(), symbol = element(), round = element();
  tile.dataset = { team: 0, slot: 0 };
  tile.querySelector = (selector) => selector === ".tracking-decision" ? marker : prob;
  marker.querySelector = (selector) => selector === ".tracking-result" ? symbol : round;
  assert.match(App.tileHTML(0, { tracking: true }), /tracking-status.*tprob.*tracking-decision.*tracking-result.*tracking-round.*tscores/);
  App.trackingTicket.updateTile(tile, null, select(2), 0.4, String);
  assert.equal(tile.style.getPropertyValue("--v"), "0.80");
  assert.equal(prob.textContent, "40%");
  assert.equal(prob.hidden, false);
  assert.equal(marker.hidden, true);
  App.trackingTicket.updateTile(tile, null, select(2), 0.1, String);
  assert.equal(tile.style.getPropertyValue("--v"), "0.20");
  const decision = { status: "correct", round: 3 };
  App.trackingTicket.updateTile(tile, decision, select(3), 1, String);
  assert.equal(tile.style.getPropertyValue("--v"), "0.00");
  assert.ok(tile.classes.has("tracking-in-period"));
  App.trackingTicket.updateTile(tile, decision, select(4));
  assert.ok(!tile.classes.has("tracking-in-period"));
  App.trackingTicket.updateTile(tile, decision, select(4, { range: [1, 4], replay: null }));
  assert.ok(tile.classes.has("tracking-in-period"));
  App.trackingTicket.updateTile(tile, decision, select(4, { replay: null }));
  assert.ok(!tile.classes.has("tracking-in-period"));
  assert.ok(tile.classes.has("pick-correct"));
  assert.equal(marker.hidden, false);
  assert.equal(prob.hidden, true);
  assert.equal(symbol.textContent, "✓");
  assert.equal(round.textContent, "R3");
  assert.equal(tile.getAttribute("aria-label"), "A · Hit decided in Round 3");
  App.trackingTicket.updateTile(tile, { status: "wrong", round: 2 }, select(4));
  assert.equal(symbol.textContent, "✗");
  assert.equal(round.textContent, "R2");
  assert.equal(tile.getAttribute("aria-label"), "A · Miss decided in Round 2");
  App.trackingTicket.updateTile(tile, null, select(1), 0.4, String);
  assert.equal(marker.hidden, true);
  assert.equal(prob.hidden, false);
  assert.equal(prob.textContent, "40%");

  App.state.stage.type = "playoffs";
  App.trackingTicket.updateTile(tile, { status: "wrong", round: 1 }, select(4), 0.4, String);
  assert.equal(marker.textContent, "✗ round.qfs");
  assert.equal(prob.hidden, false);
  assert.equal(prob.textContent, "40%");
});

test("header reflow moves stable widgets, fades in the trend, and preserves running motion on identical paints", () => {
  const calls = [];
  let reduced = false;
  function node(left, top, width, height) {
    return {
      left, top, width, height, hidden: false, current: {},
      getBoundingClientRect() {
        const visual = this.motion?.effect.target === this ? this.current : {};
        return { left: this.left + (visual.x ?? 0), top: this.top + (visual.y ?? 0),
          width: this.width, height: visual.height ?? this.height };
      },
      animate(frames) {
        const motion = this.motion = { effect: { target: this }, playState: "running",
          cancel() { this.playState = "idle"; this.effect.target = null; } };
        calls.push({ node: this, motion, frames });
        return motion;
      },
    };
  }
  const header = node(25, 50, 400, 35), stat = node(75, 50, 80, 35), trend = node(165, 85, 132, 38);
  trend.hidden = true;
  header.querySelectorAll = () => [stat, trend];
  const name = { value: "A" }, root = { children: [{ querySelector: () => name }], animate() {}, querySelectorAll: () => [header] };
  let comparing = false;
  const panel = { classList: { toggle(key, on) {
    assert.equal(key, "mode-comparing");
    if (comparing !== on) header.height = on ? 80 : 65;
    comparing = on;
  } } };
  const card = { name: "A", slots: [] }, App = { $: (id) => id === "pickemPanel" ? panel : root, I18N: { getLocale: () => "en" },
    state: { event: { id: "test" }, stage: { id: "stage" }, cards: [card] }, reducedMotion: () => reduced };
  runInNewContext(readFileSync(`${__dirname}/../js/app/pickem.js`, "utf8"), {
    window: { App }, document: {}, getComputedStyle: (el) => ({ opacity: el.current.opacity ?? "1" }),
  });
  const { updateCards } = App.trackingTicket;
  updateCards({}, () => "", () => { stat.left = 100; }); // first paint
  assert.equal(calls.length, 0);
  const period = { baseRound: 1 };
  updateCards(period, () => "", () => { stat.left = 130; trend.hidden = false; });
  assert.equal(comparing, true);
  assert.deepEqual(calls.map(({ node }) => node), [header, stat, trend]);
  assert.equal(calls[0].frames[0].height, "35px");
  assert.equal(calls[1].frames[0].translate, "-30px 0px");
  assert.equal(calls[2].frames[0].opacity, 0);

  header.current.height = 55;
  stat.current.x = -12;
  trend.current = { y: 2, opacity: "0.5" };
  updateCards(period, () => "", () => {});
  assert.equal(calls.length, 3);
  assert.ok(calls.every(({ node, motion }) => motion.effect.target === node && motion.playState === "running"));
  updateCards({ live: true }, () => "", () => { stat.left = 150; trend.left += 10; });
  assert.equal(comparing, false);
  assert.equal(calls[3].frames[0].height, "55px");
  assert.equal(calls[4].frames[0].translate, "-32px 0px");
  assert.equal(calls[5].frames[0].translate, "-10px 2px");
  assert.equal(calls[5].frames[0].opacity, "0.5");
  assert.ok(calls.slice(0, 3).every(({ motion }) => motion.playState === "idle"));
  reduced = true;
  updateCards({}, () => "", () => { stat.left = 160; });
  assert.equal(calls.length, 6);
  assert.ok(calls.every(({ motion }) => motion.playState === "idle"));
  reduced = false;
  App.state.stage.id = "next-stage";
  updateCards({}, () => "", () => { stat.left = 90; trend.hidden = true; });
  assert.equal(calls.length, 6);
});

test("tracking shows outcome badges only for confirmed results, not extreme forecasts", () => {
  const App = {
    state: { many: { view: "avg" }, target: 5 }, reducedMotion: () => true,
    pct: (p) => `${(p * 100).toFixed(1)}%`, fmtNum: (n, digits) => n.toFixed(digits), esc: String,
    t: (key, values) => key === "clinched.label" ? "Target reached" : values?.value ?? key,
    timelinePointLabel: (round) => `After R${round}`,
  };
  runInNewContext(readFileSync(`${__dirname}/../js/app/pickem.js`, "utf8"), {
    window: { App }, document: { createElement: () => ({ content: { childNodes: [] } }) },
  });
  const { updateStats, statsHTML } = App.trackingTicket;
  assert.match(statsHTML(0), /role="img" aria-label="Target reached" title="Target reached" hidden>✓/);

  const nodes = new Map();
  const card = { querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector, {
      querySelector: card.querySelector, classList: { toggle() {} }, childNodes: [], getAttribute() {}, setAttribute() {},
    });
    return nodes.get(selector);
  } };
  const update = (destination, outcome = {}) => updateStats(card, { baseRound: 2, endRound: 3 }, {
    metric: String, destination, baseline: 0.5, ...outcome,
  });
  const isHidden = (selector) => nodes.get(selector).hidden;
  const assertHeadline = (value, busted, clinched) => {
    assert.deepEqual([".tracking-value", ".busted-badge", ".clinched-badge"].map(isHidden), [!value, !busted, !clinched]);
    assert.equal(isHidden(".tracking-delta"), false);
  };
  update(0.9999);
  assertHeadline(true, false, false);
  assert.equal(nodes.get(".tracking-value").textContent, "100.0%");
  update(1, { clinched: true });
  assertHeadline(false, false, true);
  update(0, { busted: true });
  assertHeadline(false, true, false);
  update(0);
  assertHeadline(true, false, false);
  assert.equal(nodes.get(".tracking-value").textContent, "0.0%");
});

test("a comparison only holds the header height when wrapping is temporary", () => {
  const calls = [];
  let comparing = false, transitioning = false;
  const panel = {
    classList: { toggle(_, on) { transitioning ||= on !== comparing; comparing = on; } },
    getAnimations: () => transitioning ? [width] : [],
  };
  const width = { transitionProperty: "max-inline-size", effect: { target: panel } };
  const header = {
    querySelectorAll: () => [],
    getBoundingClientRect() {
      const wrapped = comparing && transitioning && width.effect.target === panel;
      return { height: this.motion?.effect.target === this ? 35 : wrapped ? 60 : 35 };
    },
    animate(frames) {
      calls.push(Array.from(frames, ({ height }) => height));
      return this.motion = { effect: { target: this }, playState: "running" };
    },
  };
  const root = { children: [{ querySelector: () => ({ value: "A" }) }], animate() {}, querySelectorAll: () => [header] };
  const App = { $: (id) => id === "pickemPanel" ? panel : root, I18N: { getLocale: () => "en" }, reducedMotion: () => false,
    state: { event: { id: "test" }, stage: { id: "stage" }, cards: [{ name: "A", slots: [] }] } };
  runInNewContext(readFileSync(`${__dirname}/../js/app/pickem.js`, "utf8"), { window: { App }, document: {} });
  const { updateCards } = App.trackingTicket;
  updateCards({ live: true }, () => "", () => {});
  updateCards({ baseRound: 1 }, () => "", () => {});
  assert.deepEqual(calls, [["35px", "35px"]]);
  assert.equal(width.effect.target, panel);
  updateCards({ baseRound: 1 }, () => "", () => {});
  assert.equal(calls.length, 1);
  assert.equal(width.effect.target, panel);
});

test("header progress follows a shared run and stays hidden on cache hits", async () => {
  const { App, state, nodes, drain } = testApp();
  const original = App.getRun(new Map()); // tracking can launch the run before the foreground request
  App.requestMany(0);
  assert.equal(nodes.get("bannerSimulation").hidden, false);
  assert.equal(nodes.get("bannerSimProgress").value, 0.2);
  assert.equal(nodes.get("bannerSimFill").style.clipPath, "inset(0 80% 0 0)");
  assert.equal(nodes.get("bannerSimProgress").ariaValueText, "1 / 5");
  assert.equal(nodes.get("bannerSimulation").title, "1 / 5");
  assert.equal(nodes.get("bannerSimPercent").textContent, "20%");
  await drain();
  await original;
  assert.equal(nodes.get("bannerSimulation").hidden, true);
  state.many.pendingKey = null;
  App.requestMany(0);
  assert.equal(nodes.get("bannerSimulation").hidden, true);
});

test("runMany does not apply an old result during the next run's debounce", async () => {
  const { App, state, applied, step, drain, nodes } = testApp();
  App.requestMany(0);
  await step();
  state.replay = 1;
  App.requestMany(350);
  await drain();
  assert.deepEqual(applied, []);
  assert.ok(App.cachedRun(new Map()));
  assert.equal(nodes.get("bannerSimulation").hidden, false);
  assert.equal(nodes.get("bannerSimProgress").value, 0, "the superseded run cannot update the banner");
  await step(350);
  await drain();
  assert.deepEqual(applied, [App.sweepKey()]);
  assert.equal(nodes.get("bannerSimulation").hidden, true);
});

function collectWatch(options) {
  const steps = swissWatchForecast(options);
  let next;
  do { next = steps.next(); } while (!next.done);
  return next.value;
}

test("watch forecasts condition the pooled blends on the winner and exclude recorded fixtures", () => {
  const makeModel = () => Array.from({ length: 16 }, () => Array(16).fill(0.5));
  const models = [makeModel(), makeModel()];
  const { trace } = runScenario(models[0], { seed: 42 });
  const [first, second] = trace.slice(-2);
  const fixed = new Map(trace.slice(0, -2).map(({ key, winner }) => [key, winner]));
  const slots = [[], [second.a], []];
  const setChance = (model, { a, b }, p) => { model[a][b] = p; model[b][a] = 1 - p; };
  setChance(models[0], first, 0.25);
  setChance(models[1], first, 0.75);
  setChance(models[0], second, 0.3);
  setChance(models[1], second, 0.7);
  const rows = collectWatch({ fixed, slots, target: 1, models, count: 4096, seed: 5 });
  assert.deepEqual(rows.map(({ key }) => key), [second.key, first.key]);
  assert.deepEqual(rows[0].chances, [1, 0]);
  const weights = [0.25, 0.75].map((p) => seriesProb(p, first.bo));
  const winnerChances = [0.3, 0.7].map((p) => seriesProb(p, second.bo));
  for (const [index, chance] of rows[1].chances.entries()) {
    const [w0, w1] = index === 0 ? weights : weights.map((weight) => 1 - weight);
    const expected = (w0 * winnerChances[0] + w1 * winnerChances[1]) / (w0 + w1);
    assert.ok(Math.abs(chance - expected) < 0.025, `expected ${expected}, got ${chance}`);
  }
  assert.equal(fixed.size, 31);
});

test("watch forecasts stay in the known round and distinguish unsupported sides from zero card chance", () => {
  const model = Array.from({ length: 16 }, () => Array(16).fill(0.5));
  const fixed = new Map([[matchKey(1, 0, 8), 0]]);
  const options = { models: [model], fixed, slots: [[], [], []], target: 1, count: 3, seed: 7 };
  const rows = collectWatch(options);
  assert.equal(rows.length, 3);
  assert.ok(rows.every(({ round, key }) => round === 1 && !fixed.has(key)));
  assert.deepEqual(rows.map(({ key }) => key), [...rows.map(({ key }) => key)].sort());
  assert.deepEqual(rows[0].chances, [0, 0]);

  const { trace } = runScenario(model, { seed: 42 });
  const last = trace.at(-1);
  model[last.a][last.b] = 1;
  model[last.b][last.a] = 0;
  const partial = new Map(trace.slice(0, -1).map(({ key, winner }) => [key, winner]));
  const [row] = collectWatch({ ...options, fixed: partial });
  assert.deepEqual(row.chances, [0, null]);
  assert.equal(row.gap, null);
});
