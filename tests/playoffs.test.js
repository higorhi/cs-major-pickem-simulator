"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../js/engine.js");
const model = require("../js/model.js");
const playoffs = require("../js/playoffs.js");

// Eight teams with descending ratings.
const teams = Array.from({ length: 8 }, (_, i) => ({ vrs: 1900 - i * 40, hltv: 900 - i * 90 }));
const probAt = (w) => model.buildModel(teams, { ...model.DEFAULT_SETTINGS, vrsWeight: w }, new Array(8).fill(0)).prob;

test("bracket structure: 1v8, 4v5 | 2v7, 3v6, bracket winners meet in the semifinals", () => {
  const trace = [];
  const r = playoffs.playBracket(probAt(0.5), (round, a, b, chance) => (chance >= 0.5 ? 0 : 1), { trace });
  assert.deepEqual(trace.filter((t) => t.round === 1).map((t) => [t.a, t.b]), [[0, 7], [3, 4], [1, 6], [2, 5]]);
  assert.deepEqual(trace.filter((t) => t.round === 2).map((t) => [t.a, t.b]), [[0, 3], [1, 2]]);
  assert.deepEqual(trace.filter((t) => t.round === 3).map((t) => [t.a, t.b]), [[0, 1]]);
  assert.equal(r.champion, 0);
  assert.deepEqual([...r.reach], [3, 2, 1, 1, 0, 0, 0, 0]);
  assert.deepEqual(trace.map((t) => t.bo), [3, 3, 3, 3, 3, 3, 5]);
});

test("title odds sum to one at every weight, and every bracket has the right reach counts", () => {
  for (const w of [0, 0.25, 0.5, 0.75, 1]) {
    const count = 5000, codes = new Uint8Array(count * 8);
    playoffs.simulateBracket(probAt(w), count, engine.mulberry32(3), codes, 0);
    for (let s = 0; s < count; s++) {
      const c = [0, 0, 0, 0];
      for (let t = 0; t < 8; t++) c[codes[s * 8 + t]]++;
      assert.deepEqual(c, [4, 2, 1, 1]);
    }
    const counts = playoffs.tallyReach(codes, count);
    assert.equal(counts.reduce((sum, c) => sum + c[3], 0), count);
    assert.ok(counts[0][3] > counts[7][3], "top seed wins more titles than the bottom seed");
  }
});

test("a fixed quarterfinal is respected in every simulated bracket", () => {
  const fixed = new Map([[engine.matchKey(1, 0, 7), 7]]);
  const count = 3000, codes = new Uint8Array(count * 8);
  playoffs.simulateBracket(probAt(0.5), count, engine.mulberry32(5), codes, 0, { fixed });
  const counts = playoffs.tallyReach(codes, count);
  assert.equal(counts[0][0], count, "seed 1 always out in the quarterfinals");
  assert.equal(counts[7][0], 0, "seed 8 always reaches the semifinals");
});

test("the Bo5 grand final matches the closed form", () => {
  // Fix every quarterfinal and semifinal so the final is always seed 1 vs seed 2.
  const fixed = new Map([
    [engine.matchKey(1, 0, 7), 0], [engine.matchKey(1, 3, 4), 3], [engine.matchKey(1, 1, 6), 1], [engine.matchKey(1, 2, 5), 2],
    [engine.matchKey(2, 0, 3), 0], [engine.matchKey(2, 1, 2), 1],
  ]);
  const prob = probAt(0.5), count = 40000, codes = new Uint8Array(count * 8);
  playoffs.simulateBracket(prob, count, engine.mulberry32(11), codes, 0, { fixed });
  const p = playoffs.tallyReach(codes, count)[0][3] / count;
  const expected = engine.seriesProb(prob[0][1], 5);
  assert.ok(Math.abs(p - expected) < 0.01, `simulated ${p.toFixed(4)} vs closed form ${expected.toFixed(4)}`);
});

test("settleBracket keeps only results on matches that actually happen", () => {
  const fixed = new Map([
    [engine.matchKey(1, 0, 7), 7], [engine.matchKey(1, 3, 4), 3],
    [engine.matchKey(2, 0, 3), 3],   // impossible: seed 1 lost its quarterfinal
    [engine.matchKey(2, 3, 7), 7],   // real semifinal
  ]);
  const { kept, removed, openRound } = playoffs.settleBracket(fixed);
  assert.deepEqual([...kept.keys()].sort(), [engine.matchKey(1, 0, 7), engine.matchKey(1, 3, 4), engine.matchKey(2, 3, 7)].sort());
  assert.equal(removed, 1);
  assert.equal(openRound, 1);
});
