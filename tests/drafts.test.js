"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createStore, resultsToKeys, STORE_VERSION } = require("../js/storage.js");
const { resolveSwissDraft, swissDraftDifferences, forecastSwissDrafts } = require("../js/drafts.js");
const { runScenario } = require("../js/engine.js");

const keys = Array.from({ length: 16 }, (_, i) => `team-${i}`);
const prob = keys.map(() => keys.map(() => 0.5));
const { trace } = runScenario(prob, { seed: 42 });
const series = "deciders-bo3";
const fixed = new Map(trace.slice(0, -1).map(({ key, winner }) => [key, winner]));
const last = trace.at(-1);
const pins = (winner) => resultsToKeys(new Map([[last.key, winner]]), keys);

test("drafts save independently of working pins and reject writes to a newer library", () => {
  const backing = new Map();
  const backend = { getItem: (key) => backing.get(key), setItem: (key, value) => backing.set(key, value) };
  const store = createStore(backend);
  const drafts = [{ id: "a", name: "Baseline", pins: [] }, { id: "b", name: "Upset", pins: pins(last.b) }];
  store.writeBracketDraftKeys("event", "stage", pins(last.a));
  assert.equal(store.writeNamedDrafts("event", "stage", drafts), "saved");
  assert.deepEqual(createStore(backend).readNamedDrafts("event", "stage"), drafts);
  assert.deepEqual(store.readNamedDrafts("event", "other"), []);
  assert.deepEqual(store.readBracketDraftKeys("event", "stage"), pins(last.a));
  const key = [...backing.keys()].find((key) => key.endsWith(":named"));
  backing.set(key, JSON.stringify({ v: STORE_VERSION + 1 }));
  assert.equal(store.readNamedDrafts("event", "stage"), null);
  assert.equal(store.writeNamedDrafts("event", "stage", drafts), "protected");
});

test("recorded results and missing feeders mask assumptions without changing saved pins", () => {
  const saved = pins(last.b);
  const unresolved = resolveSwissDraft(saved, keys, new Map(), series);
  assert.equal(unresolved.pins.size, 0);
  assert.equal(unresolved.inactive[0].reason, "unavailable");
  const recorded = resolveSwissDraft(saved, keys, new Map([...fixed, [last.key, last.a]]), series);
  assert.equal(recorded.inactive[0].reason, "recorded");
  assert.equal(recorded.trace.at(-1).winner, last.a);
  assert.equal(saved[0].winner, keys[last.b]);
});

test("only different winners on shared fixtures enter the winner summary", () => {
  const baseline = resolveSwissDraft([], keys, fixed, series);
  const upset = resolveSwissDraft(pins(last.b), keys, fixed, series);
  const result = swissDraftDifferences(baseline, upset);
  assert.equal(result.fixtures.length, 0);
  assert.deepEqual(result.winners.map(([a, b]) => [a.winner, b.winner]), [[null, last.b]]);
});

test("the forecast compares the same draws and distinguishes complete scores from partial odds", () => {
  const sides = [resolveSwissDraft([], keys, fixed, series), resolveSwissDraft(pins(last.a), keys, fixed, series)];
  const run = (sides) => {
    const steps = forecastSwissDrafts({ sides, fixed, series, cards: [[[last.a, 1]]], target: 1, models: [prob], count: 1024, seed: 30 });
    let next;
    do { next = steps.next(); } while (!next.done);
    return next.value;
  };
  const [a, b] = run(sides);
  assert.equal(a.complete, false);
  assert.ok(Math.abs(a.cards[0] - 0.5) < 0.06);
  assert.ok(Math.abs(a.teams[last.a] - 0.5) < 0.06);
  assert.equal(b.complete, true);
  assert.equal(b.cards[0], 1);
  assert.deepEqual(run([sides[0], sides[0]]), [a, a]);
});

test("settled card chances are exact even while some picks remain open", () => {
  const { draftTargetOutcome } = require("../js/drafts.js");
  assert.equal(draftTargetOutcome({ correct: 5, open: 2 }, 5), 1);
  assert.equal(draftTargetOutcome({ correct: 3, open: 1 }, 5), 0);
  assert.equal(draftTargetOutcome({ correct: 3, open: 2 }, 5), null);
});

test("three drafts distinguish shared winner changes from fixtures known only on some sides", () => {
  const match = (key, winner) => ({ key, winner });
  const shared = match("shared", 1);
  const [a, b, c] = [
    { trace: [shared, match("two-sides", 2)] },
    { trace: [shared, match("two-sides", 3)] },
    { trace: [match("shared", 0), match("third-only", null)] },
  ];
  const { winners, fixtures } = swissDraftDifferences(a, b, c);
  assert.deepEqual(winners.map((row) => row.map(({ winner }) => winner)), [[1, 1, 0]]);
  assert.deepEqual(fixtures.map((row) => row.map((fixture) => fixture?.key)), [
    ["two-sides", "two-sides", undefined], [undefined, undefined, "third-only"],
  ]);
});
