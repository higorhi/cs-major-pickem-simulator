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

test("bracket drafts use stable team keys and stay scoped to the event and stage", () => {
  const be = fakeBackend();
  const store = storage.createStore(be);
  const stageKeys = ["navi", "fut", "g2"];
  const pins = new Map([["1:0:1", 0], ["2:0:2", 2]]);
  assert.equal(store.writeBracketDraft(event.id, "stage-2", pins, stageKeys), true);
  assert.deepEqual(JSON.parse(be.map.get(`major-sim:${event.id}:stage-2:bracket-draft`)), {
    v: storage.STORE_VERSION,
    pins: [{ round: 1, a: "navi", b: "fut", winner: "navi" }, { round: 2, a: "navi", b: "g2", winner: "g2" }],
  });
  assert.equal(store.readStage(event.id, "stage-2"), null, "pins are not stage results or cards");

  const reloaded = storage.createStore(be);
  assert.deepEqual(reloaded.readBracketDraft(event.id, "stage-2", stageKeys), pins);
  assert.deepEqual(reloaded.readBracketDraft(event.id, "stage-2", ["g2", "fut", "navi"]), new Map([["1:1:2", 2], ["2:0:2", 0]]));
  assert.deepEqual(reloaded.readBracketDraft(event.id, "stage-2", ["fut", "navi"]), new Map([["1:0:1", 1]]));
  assert.deepEqual(reloaded.readBracketDraft(event.id, "stage-1", stageKeys), new Map());
  assert.deepEqual(reloaded.readBracketDraft("another-major", "stage-2", stageKeys), new Map());
  assert.equal(reloaded.writeBracketDraft(event.id, "stage-2", new Map(), stageKeys), true);
  assert.deepEqual(store.readBracketDraft(event.id, "stage-2", stageKeys), new Map());
});

test("draft writes and whole-stage replacements preserve each other's data", () => {
  const stageKey = `major-sim:${event.id}:stage-2`;
  const stage = { v: 2, target: 5, results: [{ round: 1, a: "navi", b: "fut", winner: "fut" }] };
  const be = fakeBackend({ [stageKey]: JSON.stringify(stage) });
  const store = storage.createStore(be);
  const stageKeys = ["navi", "fut"];
  const pins = new Map([["1:0:1", 0]]);
  store.migrate(event);
  assert.deepEqual(store.readBracketDraft(event.id, "stage-2", stageKeys), new Map());
  assert.equal(store.writeBracketDraft(event.id, "stage-2", pins, stageKeys), true);
  assert.deepEqual(store.readStage(event.id, "stage-2"), stage);
  assert.equal(store.writeStage(event.id, "stage-2", { target: 6, results: stage.results }), true);
  assert.deepEqual(store.readBracketDraft(event.id, "stage-2", stageKeys), pins);
});

test("bracket drafts ignore malformed pins and leave newer drafts intact", () => {
  const draftKey = `major-sim:${event.id}:stage-2:bracket-draft`;
  const good = { round: 1, a: "navi", b: "fut", winner: "navi" };
  const be = fakeBackend({ [draftKey]: JSON.stringify({ v: storage.STORE_VERSION, pins: [
    null, { ...good, round: "2" }, { ...good, round: 2, b: "navi" }, { ...good, round: 3, winner: "g2" },
    { ...good, round: 4, b: "toString" }, good,
  ] }) });
  const store = storage.createStore(be);
  const stageKeys = ["navi", "fut", "g2"];
  assert.deepEqual(store.readBracketDraft(event.id, "stage-2", stageKeys), new Map([["1:0:1", 0]]));

  const newer = JSON.stringify({ v: storage.STORE_VERSION + 1, pins: [good] });
  be.setItem(draftKey, newer);
  assert.equal(store.writeBracketDraft(event.id, "stage-2", new Map(), stageKeys), false);
  assert.equal(store.newerData, true);
  assert.equal(store.available, true);
  assert.equal(be.getItem(draftKey), newer);
  const reloaded = storage.createStore(be);
  assert.deepEqual(reloaded.readBracketDraft(event.id, "stage-2", stageKeys), new Map());
  assert.equal(reloaded.newerData, true);
});

test("bracket draft saves report unavailable storage and backend failures", () => {
  const be = fakeBackend();
  const store = storage.createStore(be);
  const stageKeys = ["navi", "fut"];
  const pins = new Map([["1:0:1", 0]]);
  assert.equal(storage.createStore(null).writeBracketDraft(event.id, "stage-2", pins, stageKeys), false);
  assert.equal(store.writeBracketDraft(event.id, "stage-2", pins, stageKeys), true);
  const snapshot = new Map(be.map);

  const unreadable = storage.createStore({ ...be, getItem: () => { throw new Error("blocked"); } });
  assert.deepEqual(unreadable.readBracketDraft(event.id, "stage-2", stageKeys), new Map());
  assert.equal(unreadable.available, false, "a failed read is reported before the first edit");
  assert.equal(unreadable.writeBracketDraft(event.id, "stage-2", new Map(), stageKeys), false);
  assert.deepEqual(be.map, snapshot);

  be.setItem = () => { throw new Error("quota"); };
  assert.equal(store.writeBracketDraft(event.id, "stage-2", new Map(), stageKeys), false);
  assert.equal(store.available, false);
  assert.deepEqual(store.readBracketDraft(event.id, "stage-2", stageKeys), pins);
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

// ------------------------------------------------------------------ card export / import

test("cards export round-trips through a share code and a file", () => {
  const s2 = [{ name: "Higor", slots: [["the-mongolz", "fut"], ["navi", "nemiga", "g2", "parivision", "1win", "liquid"], ["lynn-vision", null]] }];
  const obj = storage.exportCards(event, { "stage-2": s2, "stage-3": [] }, new Date("2026-11-27T22:00:00Z"));
  assert.deepEqual(Object.keys(obj.stages), ["stage-2"]);
  const code = storage.toShareCode(obj);
  assert.match(code, /^USCG1:[A-Za-z0-9_-]+$/);
  for (const text of [code, JSON.stringify(obj, null, 2)]) {
    const r = storage.parseCardsImport(text, event);
    assert.equal(r.ok, true);
    assert.equal(r.count, 1);
    assert.deepEqual(r.stages["stage-2"], s2);
  }
  // Non-ASCII names survive the share code.
  const joao = storage.exportCards(event, { "stage-2": [{ ...s2[0], name: "João ✓" }] });
  assert.equal(storage.parseCardsImport(storage.toShareCode(joao), event).stages["stage-2"][0].name, "João ✓");
});

test("cards import rejects foreign or broken input and cleans bad teams", () => {
  assert.equal(storage.parseCardsImport("", event).ok, false);
  assert.equal(storage.parseCardsImport("", event).error, "empty");
  assert.equal(storage.parseCardsImport("hello", event).error, "unreadable");
  assert.equal(storage.parseCardsImport(JSON.stringify({ kind: "other" }), event).error, "notCards");
  const other = storage.parseCardsImport(JSON.stringify({ kind: storage.CARDS_KIND, event: "cologne-2026", eventName: "IEM Cologne 2026", stages: {} }), event);
  assert.deepEqual([other.error, other.values], ["otherEvent", { other: "IEM Cologne 2026" }]);
  const messy = { kind: storage.CARDS_KIND, version: 1, event: "singapore-2026", stages: {
    "stage-2": [{ name: "  A very long friend name that keeps going ", slots: [["navi", "vitality"], ["navi", "g2", "fut", "1win", "liquid", "nip"], [null, null]] }, { name: "bad", slots: [["navi"]] }],
    "stage-9": [{ name: "x", slots: [] }],
  } };
  const r = storage.parseCardsImport(JSON.stringify(messy), event);
  assert.equal(r.ok, true);
  assert.equal(r.count, 1);
  const c = r.stages["stage-2"][0];
  assert.equal(c.name.length, 24);
  assert.deepEqual(c.slots[0], ["navi", null], "Vitality is not in Stage 2");
  assert.equal(c.slots[1][0], null, "a team can only be used once per card");
  assert.deepEqual(r.warnings, [
    { code: "unknownTeam", values: { stage: "stage-2", team: "vitality" } },
    { code: "malformed", values: { stage: "stage-2" } },
    { code: "unknownStage", values: { stage: "stage-9" } },
  ]);
});

test("merging imported cards adds with unique names, replaces, and respects the limit", () => {
  const mine = [{ name: "Higor", slots: [] }, { name: "Davi", slots: [] }];
  const theirs = [{ name: "Davi", slots: [] }, { name: "João", slots: [] }];
  const add = storage.mergeCards(mine, theirs, "add", 8);
  assert.deepEqual(add.cards.map((c) => c.name), ["Higor", "Davi", "Davi (2)", "João"]);
  assert.equal(add.added, 2);
  const rep = storage.mergeCards(mine, theirs, "replace", 8);
  assert.deepEqual(rep.cards.map((c) => c.name), ["Davi", "João"]);
  const full = storage.mergeCards(Array.from({ length: 7 }, (_, i) => ({ name: "C" + i })), theirs, "add", 8);
  assert.equal(full.cards.length, 8);
  assert.equal(full.skipped, 1);
});
