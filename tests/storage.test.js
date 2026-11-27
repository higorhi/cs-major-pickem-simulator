"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const storage = require("../js/storage.js");

global.self = global;
self.MajorEvents = [];
require("../events/singapore-2026.js");
const event = self.MajorEvents[0];
const keys = event.stages.find((s) => s.id === "stage-2").seeds;
const LEGACY = { "singapore-2026:stage-2": "major-sim:singapore-2026-stage2" };

const fakeBackend = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
};
const v1 = {
  settings: { vrsWeight: 0.5, vrsScale: 500, hltvScaleMode: "auto", hltvScaleManual: 0.6 },
  adjusts: keys.map((k) => (k === "astralis" ? -30 : k === "navi" ? 40 : 0)),
  cards: [{ name: "Card A", slots: [[6, 0], [4, 1, 2, 12, 3, 10], [14, -1]] }],
  target: 6, count: 100000, seed: 42,
  results: [["1:4:12", 12], ["1:0:8", 0]],
};

test("legacy single-stage data migrates to shared, event and stage keys (copy-only)", () => {
  const be = fakeBackend({ "major-sim:singapore-2026-stage2": JSON.stringify(v1) });
  const store = storage.createStore(be, LEGACY);
  store.migrate(event);
  assert.ok(be.map.has("major-sim:singapore-2026-stage2"), "legacy key kept");

  const shared = store.readShared();
  assert.equal(shared.v, storage.STORE_VERSION);
  assert.equal(shared.settings.vrsScale, 500);
  assert.equal(shared.count, 100000);

  const ev = store.readEvent("singapore-2026");
  assert.equal(ev.adjusts.astralis, -30);
  assert.equal(ev.adjusts.navi, 40);

  const st = store.readStage("singapore-2026", "stage-2");
  assert.equal(st.target, 6);
  assert.deepEqual(st.cards[0].slots, [["the-mongolz", "fut"], ["navi", "nemiga", "g2", "parivision", "1win", "liquid"], ["lynn-vision", null]]);
  assert.deepEqual(st.results, [{ round: 1, a: "navi", b: "parivision", winner: "parivision" }, { round: 1, a: "fut", b: "flyquest", winner: "fut" }]);
  assert.equal(store.readStage("singapore-2026", "stage-1"), null);

  // Back to the in-memory shape
  assert.deepEqual(storage.cardsFromKeys(st.cards, keys)[0].slots, [[6, 0], [4, 1, 2, 12, 3, 10], [14, -1]]);
  assert.deepEqual([...storage.resultsFromKeys(st.results, keys)], [["1:4:12", 12], ["1:0:8", 0]]);

  // Running again changes nothing
  const snapshot = new Map(be.map);
  store.migrate(event);
  assert.deepEqual(be.map, snapshot);
});

test("interim unversioned stage data is upgraded in place; shared and event data are not overwritten", () => {
  const be = fakeBackend({
    "major-sim:singapore-2026:stage-2": JSON.stringify(v1),
    "major-sim:settings": JSON.stringify({ v: 2, settings: { vrsScale: 450 } }),
  });
  const store = storage.createStore(be, LEGACY);
  store.migrate(event);
  assert.equal(store.readShared().settings.vrsScale, 450);
  assert.equal(store.readStage("singapore-2026", "stage-2").target, 6);
  assert.equal(store.readEvent("singapore-2026").adjusts.astralis, -30);
});

test("data written by a newer version is neither read nor overwritten", () => {
  const newer = JSON.stringify({ v: storage.STORE_VERSION + 1, cards: ["future"] });
  const be = fakeBackend({ "major-sim:singapore-2026:stage-2": newer });
  const store = storage.createStore(be, LEGACY);
  store.migrate(event);
  assert.equal(store.readStage("singapore-2026", "stage-2"), null);
  assert.equal(store.newerData, true);
  assert.equal(store.writeStage("singapore-2026", "stage-2", { target: 5 }), false);
  assert.equal(be.map.get("major-sim:singapore-2026:stage-2"), newer);
});

test("shared settings, event adjustments and stage data live under separate keys", () => {
  const be = fakeBackend();
  const store = storage.createStore(be);
  store.writeShared({ settings: { vrsScale: 600 } });
  store.writeStage("singapore-2026", "stage-2", { target: 7 });
  store.writeStage("singapore-2026", "stage-3", { target: 4 });
  assert.equal(store.readShared().settings.vrsScale, 600);
  assert.equal(store.readStage("singapore-2026", "stage-2").target, 7);
  assert.equal(store.readStage("singapore-2026", "stage-3").target, 4);
  const none = storage.createStore(null);
  assert.equal(none.available, false);
  assert.equal(none.writeShared({}), false);
});

test("shipped results win over entered ones; conflicts are reported", () => {
  const shipped = new Map([["1:0:8", 0], ["1:4:12", 12]]);
  const entered = new Map([["1:0:8", 8], ["1:4:12", 12], ["1:1:9", 1]]);
  const { merged, own, replaced } = storage.mergeResults(shipped, entered);
  assert.deepEqual([...merged], [["1:0:8", 0], ["1:4:12", 12], ["1:1:9", 1]]);
  assert.deepEqual([...own], [["1:1:9", 1]]);
  assert.deepEqual(replaced, ["1:0:8"]);
});

test("playoff cards round-trip through team keys", () => {
  const keys8 = ["navi", "the-mongolz", "nemiga", "fut", "parivision", "g2", "liquid", "1win"];
  const cards = [{ name: "Card A", picks: [0, 3, 1, 2, 0, 1, -1] }];
  const stored = storage.cardsToKeys(cards, keys8);
  assert.deepEqual(stored[0].picks, ["navi", "fut", "the-mongolz", "nemiga", "navi", "the-mongolz", null]);
  assert.deepEqual(storage.cardsFromKeys(stored, keys8), cards);
});
