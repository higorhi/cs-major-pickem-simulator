"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const storage = require("../js/storage.js");
const { QUARTERFINALS } = require("../js/playoffs.js");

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

test("results files round-trip all saved Swiss and playoff rows without other data", () => {
  const swiss = { round: 5, a: keys[0], b: keys[1], winner: keys[1] };
  const playoff = { round: 3, a: "future-team", b: keys[0], winner: keys[0] };
  const saved = { "stage-2": [{ ...swiss, private: "discard" }], playoffs: [playoff], unrelated: [swiss] };
  const data = storage.exportMatchResults(event, (id) => saved[id]);
  assert.deepEqual(data.stages, { "stage-2": [swiss], playoffs: [playoff] });
  assert.deepEqual(Object.keys(data), ["kind", "v", "event", "stages"]);
  const parsed = storage.parseMatchResults(JSON.stringify(data), event);
  assert.equal(parsed.ok, true);
  assert.deepEqual({ ...parsed.stages }, data.stages);
});

test("results import rejects invalid files and duplicate fixtures without accepting partial data", () => {
  const row = { round: 1, a: "a", b: "b", winner: "a" };
  const data = storage.exportMatchResults(event, (id) => id === "stage-2" ? [row] : []);
  const parse = (obj) => storage.parseMatchResults(JSON.stringify(obj), event);
  assert.equal(storage.parseMatchResults("{", event).error, "unreadable");
  assert.equal(parse(storage.exportCards(event, {})).error, "notResults");
  assert.equal(parse({ ...data, v: 2 }).error, "version");
  assert.equal(parse({ ...data, event: "other" }).error, "otherEvent");
  assert.equal(parse({ ...data, stages: [] }).error, "invalid");
  assert.equal(parse({ ...data, stages: {} }).error, "empty");
  assert.equal(parse({ ...data, stages: { unrelated: [row] } }).error, "unknownStage");
  for (const invalid of [{ ...row, winner: "c" }, { ...row, round: 0 }, { ...row, a: "", winner: "" }]) {
    assert.equal(parse({ ...data, stages: { "stage-2": [row, invalid] } }).error, "invalidStage");
  }
  assert.equal(parse({ ...data, stages: { playoffs: [{ ...row, round: 4 }] } }).error, "invalidStage");
  assert.equal(parse({ ...data, stages: { "stage-2": [row, { ...row, a: "b", b: "a", winner: "b" }] } }).error, "duplicate");
});

test("M1 packs one known result into seven characters and fixes its wire representation", async () => {
  const row = { round: 1, a: "fut", b: "flyquest", winner: "fut" };
  const data = storage.exportMatchResults(event, (id) => id === "stage-2" ? [row] : []);
  assert.equal(await storage.toMatchResultsCode(data, event), "M1:AQgg");
  const parsed = await storage.parseMatchResultsImport("\n M1:AQgg \t", event);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.stages["stage-2"], [row]);
});

test("packed results preserve sparse fixtures and winners across every stage", async () => {
  const teams = event.shareCodebook.teams;
  const results = Object.fromEntries(event.stages.map((stage, i) => [stage.id,
    Array.from({ length: i + 3 }, (_, j) => ({
      round: (j % (i === 3 ? 3 : 5)) + 1, a: teams[j + i], b: teams[31 - j], winner: teams[j % 2 ? j + i : 31 - j],
    }))]));
  const data = storage.exportMatchResults(event, (id) => results[id]);
  const code = await storage.toMatchResultsCode(data, event);
  const parsed = await storage.parseMatchResultsImport(code, event);
  const canonical = (rows) => rows.map(({ round, a, b, winner }) => [round, ...[a, b].sort(), winner].join(":")).sort();
  assert.equal(parsed.ok, true);
  assert.ok(code.length <= 50, `18 results should occupy at most 50 characters, got ${code.length}`);
  for (const [id, rows] of Object.entries(results)) assert.deepEqual(canonical(parsed.stages[id]), canonical(rows));
  const shuffled = storage.exportMatchResults(event, (id) => results[id].toReversed().map(({ a, b, ...row }) => ({ ...row, a: b, b: a })));
  assert.equal(await storage.toMatchResultsCode(shuffled, event), code);
});

test("results codes use compressed portable data when a team or the event lacks a codebook entry", async () => {
  const noBook = { ...event, shareCodebook: undefined };
  for (const target of [event, noBook]) {
    const rows = [1, 2, 3].flatMap((round) => ["legacy", "mouz", "navi"].map((b) =>
      ({ round, a: "future-team-É", b, winner: "future-team-É" })));
    const data = storage.exportMatchResults(target, (id) => id === "playoffs" ? rows : []);
    const code = await storage.toMatchResultsCode(data, target);
    const [header] = Buffer.from(code.slice(3), "base64url");
    assert.equal(header, 128);
    assert.ok(code.length < JSON.stringify(data).length);
    const parsed = await storage.parseMatchResultsImport(code, target);
    assert.deepEqual(parsed.stages.playoffs, rows);
    const foreign = await storage.parseMatchResultsImport(code, { ...target, id: "different" });
    assert.equal(foreign.error, "otherEvent");
  }
});

test("portable result codes can be generated and opened without compression", async (t) => {
  t.mock.method(globalThis, "CompressionStream", () => { throw new Error("Compression unavailable"); });
  const row = { round: 1, a: "fut", b: "unknown-team", winner: "fut" };
  const data = storage.exportMatchResults(event, (id) => id === "stage-2" ? [row] : []);
  const code = await storage.toMatchResultsCode(data, event);
  assert.equal(Buffer.from(code.slice(3), "base64url")[0], 0);
  const parsed = await storage.parseMatchResultsImport(code, event);
  assert.deepEqual(parsed.stages["stage-2"], [row]);
});

test("results import rejects damaged or incompatible share codes and still accepts JSON", async () => {
  const read = (text, target = event) => storage.parseMatchResultsImport(text, target);
  const code = (bytes) => "M1:" + Buffer.from(bytes).toString("base64url");
  assert.equal((await read("M2:AQgg")).error, "codeVersion");
  assert.equal((await read("USCG3:AQgg")).error, "notResults");
  assert.equal((await read("M1:A!gg")).error, "codeUnreadable");
  assert.equal((await read("M1:" + "A".repeat(350000))).error, "codeUnreadable");
  assert.equal((await read(code([1, 8]))).error, "codeUnreadable");
  assert.equal((await read(code([1, 8, 160]))).error, "codeUnreadable");
  assert.equal((await read(code([1, 8, 32, 4, 16]))).error, "duplicate");
  assert.equal((await read(code([1, 8, 60]))).error, "invalidStage");
  assert.equal((await read("M1:AQgg", { ...event, shareCodebook: { ...event.shareCodebook, id: 2 } })).error, "otherEvent");
  const original = storage.exportMatchResults(event, (id) => id === "stage-2" ? [{ round: 3, a: "fut", b: "flyquest", winner: "flyquest" }] : []);
  assert.deepEqual({ ...(await read(JSON.stringify(original))).stages }, original.stages);
});

test("results-only writes preserve raw cards, stage preferences, drafts and settings", () => {
  const id = "stage-2", key = `major-sim:${event.id}:${id}`;
  const saved = { v: storage.STORE_VERSION, cards: [{ name: "A", slots: [[null, keys[0]], [], []] }], target: 6, view: 2, overrides: { [keys[0]]: 30 } };
  const draft = JSON.stringify({ v: storage.STORE_VERSION, pins: [{ round: 1, a: keys[0], b: keys[1], winner: keys[1] }] });
  const settings = JSON.stringify({ v: storage.STORE_VERSION, seed: 42 });
  const be = fakeBackend({ [key]: JSON.stringify(saved), [`${key}:bracket-draft`]: draft, "major-sim:settings": settings });
  const store = storage.createStore(be);
  const rows = [{ round: 1, a: keys[0], b: keys[1], winner: keys[0] }];
  assert.equal(store.writeStageResults(event.id, id, store.readStage(event.id, id), rows), "saved");
  assert.deepEqual(store.readStage(event.id, id), { ...saved, results: rows });
  assert.equal(be.getItem(`${key}:bracket-draft`), draft);
  assert.equal(be.getItem("major-sim:settings"), settings);

  const future = JSON.stringify({ ...saved, v: storage.STORE_VERSION + 1 });
  be.setItem(key, future);
  assert.equal(store.writeStageResults(event.id, id, saved, rows), "protected");
  assert.equal(be.getItem(key), future);
  assert.equal(store.newerData, true);
  be.setItem = () => { throw new Error("storage blocked"); };
  assert.equal(store.writeStageResults(event.id, "playoffs", {}, rows), "session");
  assert.equal(storage.createStore(null).writeStageResults(event.id, id, saved, rows), "session");
});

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
  assert.deepEqual(st.cards[0].slots, [["fut", "the-mongolz"], ["1win", "g2", "liquid", "navi", "nemiga", "parivision"], ["lynn-vision"]]);
  assert.deepEqual(st.results, [{ round: 1, a: "navi", b: "parivision", winner: "parivision" }, { round: 1, a: "fut", b: "flyquest", winner: "fut" }]);
  assert.equal(store.readStage("singapore-2026", "stage-1"), null);

  // Back to the in-memory shape
  assert.deepEqual(storage.cardsFromKeys(st.cards, keys)[0].slots, [[0, 6], [3, 2, 10, 4, 1, 12], [14, -1]]);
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

test("Swiss card edits retain inactive keys across replacement, reorder and reload", () => {
  const be = fakeBackend();
  const store = storage.createStore(be);
  const keyed = [
    { name: "Same", slots: [["a", "b"], ["c", null, null, null, null, null], [null, null]] },
    { name: "Same", slots: [["d", null], [null, null, null, null, null, null], [null, "b"]] },
  ];
  const changedKeys = ["d", "a", "c", "e"];
  const { cards, held } = storage.partitionStageCards(keyed, changedKeys, false);
  const [first, second] = cards;
  assert.deepEqual(first.slots, [[1, -1], [2, -1, -1, -1, -1, -1], [-1, -1]]);
  assert.deepEqual(held.get(first), [{ slot: 0, key: "b" }]);
  assert.deepEqual(held.get(second), [{ slot: 2, key: "b" }]);

  first.name = "Renamed";
  first.slots[1][1] = 3;
  const added = { name: "Same", slots: [[-1, -1], [-1, -1, -1, -1, -1, -1], [-1, -1]] };
  const saved = storage.mergeStageCards([second, added, first], held, changedKeys);
  assert.deepEqual(saved, [{ name: "Same", slots: [["d"], [], ["b"]] }, { name: "Same", slots: [[], [], []] },
    { name: "Renamed", slots: [["a", "b"], ["c", "e"], []] }]);
  assert.equal(store.writeStage(event.id, "stage-3", { cards: saved }), true);

  const reloaded = storage.createStore(be).readStage(event.id, "stage-3");
  assert.equal(reloaded.v, storage.STORE_VERSION);
  const restored = storage.partitionStageCards(reloaded.cards, ["b", "a", "c", "d", "e"], false);
  assert.equal(restored.held.size, 0);
  assert.deepEqual(restored.cards.map((c) => c.slots), [
    [[3, -1], [-1, -1, -1, -1, -1, -1], [0, -1]], added.slots, [[1, 0], [2, 4, -1, -1, -1, -1], [-1, -1]],
  ]);
});

test("card replacement picks, explicit clears and deletion consume only the intended held picks", () => {
  const keyed = Array.from({ length: 3 }, () => ({
    name: "Same", slots: [["a", "b"], [null, null, null, null, null, null], [null, null]],
  }));
  const keys = ["c"];
  const { cards, held } = storage.partitionStageCards(keyed, keys, false);
  const [edit, clear, remove] = cards;
  edit.slots[0][0] = 0;                      // only one held pick can still fit in this group
  held.delete(clear);                         // clear even though the projection already looks empty
  cards.splice(cards.indexOf(remove), 1);      // removal uses the object, not its duplicate name
  const merged = storage.mergeStageCards(cards, held, keys);
  assert.deepEqual(merged.map((c) => c.slots[0]), [["a", "c"], []]);
  assert.deepEqual([...held], [[edit, [{ slot: 0, key: "a" }]]]);
  edit.slots[0][0] = -1;
  assert.deepEqual(storage.mergeStageCards(cards, held, keys)[0].slots[0], ["a"], "an overwritten key never revives");
  held.delete(edit); // explicit clear of remaining inactive work
  assert.deepEqual(storage.mergeStageCards(cards, held, keys)[0].slots[0], []);
});

test("playoff cards keep their slots and require a reachable feeder path", () => {
  const keys = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const saved = [{ name: "Bracket", picks: ["a", "d", "b", "c", "a", "c", "a"] }];
  const reversedPair = ["h", "b", "c", "d", "e", "f", "g", "a"];
  const reordered = storage.partitionStageCards(saved, reversedPair, true, QUARTERFINALS);
  assert.deepEqual(reordered.cards[0].picks, [7, 3, 1, 2, 7, 2, 7]);
  assert.equal(reordered.held.size, 0, "swapping within a quarterfinal preserves the path");

  const shifted = ["e", "b", "c", "d", "a", "f", "g", "h"];
  const { cards, held } = storage.partitionStageCards(saved, shifted, true, QUARTERFINALS);
  const card = cards[0];
  assert.deepEqual(card.picks, [-1, 3, 1, 2, -1, 2, -1], "the team is still in the same half, but its saved feeder is not");
  assert.deepEqual(held.get(card), [{ slot: 0, key: "a" }, { slot: 4, key: "a" }, { slot: 6, key: "a" }]);
  card.picks[2] = 6; // edit the other half without erasing this path
  const merged = storage.mergeStageCards(cards, held, shifted);
  assert.deepEqual(merged[0].picks, ["a", "d", "g", "c", "a", "c", "a"]);
  const be = fakeBackend();
  assert.equal(storage.createStore(be).writeStage(event.id, "playoffs", { cards: merged }), true);
  const reloaded = storage.createStore(be).readStage(event.id, "playoffs");
  const restored = storage.partitionStageCards(reloaded.cards, keys, true, QUARTERFINALS);
  assert.deepEqual(restored.cards[0].picks, [0, 3, 6, 2, 0, 2, 0]);
  assert.equal(restored.held.size, 0);
});

test("keyed results retain changed round pairings and missing teams until the former fixtures return", () => {
  const later = { round: 2, a: "a", b: "b", winner: "a" };
  const missing = { round: 1, a: "c", b: "d", winner: "d" };
  const opener = { round: 1, a: "a", b: "b", winner: "a" };
  const changed = ["b", "e", "a", "c"];
  const { active, held } = storage.partitionStageResults([opener, later, missing, { ...opener, winner: "c" }], changed, (r) => r.round === 1);
  assert.deepEqual(active, [opener]);
  assert.deepEqual(held, [later, missing]);
  assert.deepEqual([...storage.resultsFromKeys(active, changed)], [["1:0:2", 2]]);
  const edit = { ...opener, a: "b", b: "a", winner: "b" };
  const results = storage.mergeStageResults([edit], [opener, ...held]);
  assert.deepEqual(results, [edit, later, missing], "only the same unordered pair in the same round is superseded");
  assert.deepEqual(storage.mergeStageResults([], held.filter((r) => r !== missing)), [later]);

  const be = fakeBackend();
  storage.createStore(be).writeStage(event.id, "stage-3", { results });
  const reloaded = storage.createStore(be).readStage(event.id, "stage-3");
  assert.deepEqual(storage.partitionStageResults(reloaded.results, ["a", "b", "c", "d"]), { active: results, held: [] });
});

test("keyed draft APIs preserve inactive matchups through a failed save fallback and reload", () => {
  const old = { round: 2, a: "a", b: "c", winner: "c" };
  const current = { round: 1, a: "a", b: "b", winner: "a" };
  const be = fakeBackend();
  const store = storage.createStore(be);
  assert.equal(store.writeBracketDraftKeys(event.id, "stage-3", [current, old]), true);
  const keys = ["b", "a", "d"];
  const { active, held } = storage.partitionStageResults(store.readBracketDraftKeys(event.id, "stage-3"), keys);
  assert.deepEqual(active, [current]);
  assert.deepEqual(held, [old]);
  const edited = storage.mergeStageResults([{ ...current, winner: "b" }], held);
  const unavailable = storage.createStore({ ...be, setItem: () => { throw new Error("quota"); } });
  assert.equal(unavailable.writeBracketDraftKeys(event.id, "stage-3", edited), false);
  assert.deepEqual(store.readBracketDraftKeys(event.id, "stage-3"), [current, old], "a failed save does not alter disk");
  assert.deepEqual(storage.partitionStageResults(edited, ["a", "b", "c"]).active, edited, "the caller's keyed fallback can reproject inactive pins");
  assert.equal(store.writeBracketDraftKeys(event.id, "stage-3", edited), true);
  const reloaded = storage.createStore(be);
  assert.deepEqual(reloaded.readBracketDraftKeys(event.id, "stage-3"), edited);
  assert.deepEqual(reloaded.readBracketDraft(event.id, "stage-3", ["c", "a", "b"]), new Map([["1:1:2", 2], ["2:0:1", 0]]));
});

test("keyed draft saves guard newer data and cannot replace a draft after failed hydration", () => {
  const draftKey = `major-sim:${event.id}:stage-2:bracket-draft`;
  const pin = { round: 1, a: "a", b: "b", winner: "a" };
  const raw = JSON.stringify({ v: storage.STORE_VERSION, pins: [pin] });
  const newer = JSON.stringify({ v: storage.STORE_VERSION + 1, pins: [pin] });
  const be = fakeBackend({ [draftKey]: raw });
  let blocked = true;
  const store = storage.createStore({ ...be, getItem: (key) => {
    if (blocked && key === draftKey) throw new Error("blocked");
    return be.getItem(key);
  } });
  assert.equal(store.writeBracketDraftKeys(event.id, "stage-2", []), false, "the write must check the stored version");
  assert.equal(store.readBracketDraftKeys(event.id, "stage-2"), null);
  blocked = false;
  assert.equal(store.writeBracketDraftKeys(event.id, "stage-2", []), false, "retrying the write cannot substitute for hydration");
  assert.equal(be.getItem(draftKey), raw);
  assert.deepEqual(store.readBracketDraftKeys(event.id, "stage-2"), [pin]);
  assert.equal(store.writeBracketDraftKeys(event.id, "stage-2", []), true);
  assert.deepEqual(store.readBracketDraftKeys(event.id, "stage-2"), []);
  be.setItem(draftKey, newer);
  assert.equal(store.writeBracketDraftKeys(event.id, "stage-2", []), false, "recheck the version even after successful hydration");
  assert.equal(store.readBracketDraftKeys(event.id, "stage-2"), null);
  assert.equal(store.newerData, true);
  assert.equal(be.getItem(draftKey), newer);
});

// ------------------------------------------------------------------ card export / import

test("cards export round-trips through compressed and legacy share codes and a JSON file", async () => {
  const s2 = [{ name: "Higor", slots: [["the-mongolz", "fut"], ["navi", "nemiga", "g2", "parivision", "1win", "liquid"], ["lynn-vision", null]] }];
  const obj = storage.exportCards(event, { "stage-2": s2, "stage-3": [] }, new Date("2026-11-27T22:00:00Z"));
  assert.deepEqual(Object.keys(obj.stages), ["stage-2"]);
  const code = await storage.toShareCode(obj);
  const legacy = `USCG1:${Buffer.from(JSON.stringify(obj)).toString("base64url")}`;
  assert.match(code, /^USCG2:[A-Za-z0-9_-]+$/);
  assert.ok(code.length < legacy.length);
  for (const text of [code, legacy, JSON.stringify(obj, null, 2)]) {
    const r = await storage.parseCardsImport(text, event);
    assert.equal(r.ok, true);
    assert.equal(r.count, 1);
    assert.deepEqual(r.stages["stage-2"], [{ ...s2[0], slots: s2[0].slots.map((group) => group.filter(Boolean).sort()) }]);
  }
  // Non-ASCII names survive the share code.
  const joao = storage.exportCards(event, { "stage-2": [{ ...s2[0], name: "João ✓" }] });
  assert.equal((await storage.parseCardsImport(await storage.toShareCode(joao), event)).stages["stage-2"][0].name, "João ✓");
});

test("Swiss storage and codes ignore slot permutations while playoff positions stay intact", async () => {
  const teams = [{ key: "a", name: "Zulu" }, { key: "z", name: "Alpha" }];
  const a = { name: "Swiss", slots: [[0, 1], [], [-1, -1]] };
  const b = { ...a, slots: [[1, 0], [], []] };
  assert.deepEqual(storage.sortSwissSlots(a.slots, teams)[0], [1, 0]);
  assert.deepEqual(storage.cardsToKeys([a], ["a", "z"]), storage.cardsToKeys([b], ["a", "z"]));
  const data = (slots) => storage.exportCards(event, {
    "stage-2": [{ name: "Swiss", slots }], playoffs: [{ name: "Playoff", picks: ["navi", null, "fut", null, "navi", "fut", "navi"] }],
  });
  const first = data([["navi", "fut"], [], []]), second = data([["fut", "navi"], [], []]);
  const code = await storage.toShareCode(first);
  assert.equal(code, await storage.toShareCode(second));
  const imported = await storage.parseCardsImport(code, event);
  assert.deepEqual(imported.stages.playoffs[0].picks, first.stages.playoffs[0].picks);
});

test("USCG3 packs rounds and names and selects compression only when it saves bytes", async () => {
  const swiss = { name: "Card A", slots: [keys.slice(0, 2), keys.slice(2, 8), keys.slice(8, 10)] };
  const playoff = { name: "João ✓", picks: ["furia", null, "fut", null, "furia", "fut", "fut"] };
  const single = storage.exportCards(event, { "stage-2": [swiss] });
  const small = await storage.toShareCode(single, event);
  assert.match(small, /^USCG3:[\w-]+$/);
  assert.ok(small.length <= 24);
  assert.equal(Buffer.from(small.slice(6), "base64url")[0] & 128, 0);
  const multi = storage.exportCards(event, { "stage-2": Array(8).fill(swiss), playoffs: [playoff] });
  const code = await storage.toShareCode(multi, event);
  assert.ok(code.length < (await storage.toShareCode(multi)).length / 2);
  assert.ok(Buffer.from(code.slice(6), "base64url")[0] & 128);
  const reordered = { ...event, teams: Object.fromEntries(Object.entries(event.teams).reverse()), stages: [...event.stages].reverse() };
  const result = await storage.parseCardsImport(code, reordered);
  assert.deepEqual(result.stages["stage-2"], multi.stages["stage-2"]);
  assert.deepEqual(result.stages.playoffs, [playoff]);
  assert.equal((await storage.parseCardsImport(small.slice(0, -2), event)).error, "unreadable");
  const other = { ...event, id: "different-event", shareCodebook: { ...event.shareCodebook, id: 2 } };
  assert.equal((await storage.parseCardsImport(small, other)).error, "otherEvent");
});

test("events without a team codebook entry can still export portable USCG2 codes", async () => {
  const extraTeam = "future-team";
  const changed = { ...event, teams: { ...event.teams, [extraTeam]: { name: "Future" } },
    stages: event.stages.map((stage) => stage.id === "stage-3" ? { ...stage, seeds: [extraTeam, ...stage.seeds.slice(1)] } : stage) };
  const data = storage.exportCards(changed, { "stage-3": [{ name: "Card A", slots: [[extraTeam], [], []] }] });
  const code = await storage.toShareCode(data, changed);
  assert.match(code, /^USCG2:/);
  assert.deepEqual((await storage.parseCardsImport(code, changed)).stages["stage-3"][0].slots, [[extraTeam], [], []]);
});

test("compressed shares reject oversized decompressed payloads", async () => {
  const { gzipSync } = require("node:zlib");
  const code = `USCG2:${gzipSync(JSON.stringify({ payload: "x".repeat(300_000) })).toString("base64url")}`;
  assert.equal((await storage.parseCardsImport(code, event)).error, "unreadable");
});

test("cards import rejects foreign or broken input and cleans bad teams", async () => {
  assert.equal((await storage.parseCardsImport("", event)).ok, false);
  assert.equal((await storage.parseCardsImport("", event)).error, "empty");
  assert.equal((await storage.parseCardsImport("hello", event)).error, "unreadable");
  assert.equal((await storage.parseCardsImport("USCG2:abc", event)).error, "unreadable");
  assert.equal((await storage.parseCardsImport(JSON.stringify({ kind: "other" }), event)).error, "notCards");
  const other = await storage.parseCardsImport(JSON.stringify({ kind: storage.CARDS_KIND, event: "cologne-2026", eventName: "IEM Cologne 2026", stages: {} }), event);
  assert.deepEqual([other.error, other.values], ["otherEvent", { other: "IEM Cologne 2026" }]);
  const messy = { kind: storage.CARDS_KIND, version: 1, event: "singapore-2026", stages: {
    "stage-2": [{ name: "  A very long friend name that keeps going ", slots: [["navi", "vitality"], ["navi", "g2", "fut", "1win", "liquid", "nip"], [null, null]] }, { name: "bad", slots: [["navi"]] }],
    "stage-9": [{ name: "x", slots: [] }],
  } };
  const r = await storage.parseCardsImport(JSON.stringify(messy), event);
  assert.equal(r.ok, true);
  assert.equal(r.count, 1);
  const c = r.stages["stage-2"][0];
  assert.equal(c.name.length, 24);
  assert.deepEqual(c.slots[0], ["navi"], "Vitality is not in Stage 2");
  assert.ok(!c.slots[1].includes("navi"), "a team can only be used once per card");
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
