"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../js/engine.js");
const model = require("../js/model.js");
const playoffs = require("../js/playoffs.js");

test("playoff consensus includes both finalists and excludes incomplete brackets", () => {
  const first = playoffs.decodeBracket(0), second = playoffs.decodeBracket(64);
  const incomplete = first.slice();
  incomplete[6] = -1;
  const { total, categories: [champion, finalist] } = playoffs.playoffConsensus([first, incomplete, second].map((picks) => ({ picks })));
  assert.equal(total, 2);
  assert.deepEqual([...champion], [[first[6], [0]], [second[6], [2]]]);
  assert.deepEqual([...finalist], [[first[4], [0, 2]], [first[5], [0, 2]]]);
});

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

test("partial playoffs start with four unselected quarterfinals and three unknown fixtures", () => {
  const prob = probAt(0.5);
  const { trace, reach, champion } = playoffs.runPartialBracketScenario(prob);
  assert.equal(reach, null);
  assert.equal(champion, null);
  const full = playoffs.runBracketScenario(prob);
  assert.deepEqual(trace, full.trace.map((t) => t.round === 1 ? { ...t, winner: null } : {
    ...t, a: null, b: null, key: null, chance: null, winner: null,
  }));
});

test("partial playoffs advance feeders independently and ignore picks on incomplete fixtures", () => {
  const prob = probAt(0.5);
  const key = engine.matchKey;
  const fixed = new Map([[key(1, 0, 7), 0], [key(1, 1, 6), 6]]);
  const forced = new Map([
    [key(1, 0, 7), 7],  // overridden by the real result
    [key(1, 2, 5), 5],
    [key(2, 0, 3), 0],  // left semifinal still missing its second feeder
    [key(2, 5, 6), 6],
    [key(3, 0, 6), 6],  // final still missing its first feeder
  ]);
  const pins = [...forced], results = [...fixed];
  const partial = playoffs.runPartialBracketScenario(prob, { fixed, forced });
  assert.equal(partial.trace[0].winner, 0);
  assert.equal(partial.trace[0].fixed, true);
  assert.deepEqual(partial.trace.slice(4), [
    { round: 2, slot: 0, a: 0, b: null, key: null, chance: null, bo: 3, winner: null, fixed: false },
    { round: 2, slot: 1, a: 6, b: 5, key: key(2, 5, 6), chance: engine.seriesProb(prob[6][5], 3), bo: 3, winner: 6, fixed: false },
    { round: 3, slot: 0, a: null, b: 6, key: null, chance: null, bo: 5, winner: null, fixed: false },
  ]);
  assert.equal(partial.champion, null);
  assert.equal(partial.reach, null);
  assert.deepEqual([...forced], pins);
  assert.deepEqual([...fixed], results);
});

test("partial playoffs expose champion and reach only after a final winner", () => {
  const prob = probAt(0.5), rounds = [1, 3, 7];
  const full = playoffs.runBracketScenario(prob, { seed: 12, rounds });
  const forced = new Map(full.trace.slice(0, 6).map((t) => [t.key, t.winner]));
  const final = full.trace[6];
  const partial = playoffs.runPartialBracketScenario(prob, { forced, rounds });
  assert.deepEqual(partial.trace, [...full.trace.slice(0, 6), { ...final, winner: null }]);
  assert.equal(partial.champion, null);
  assert.equal(partial.reach, null);

  forced.set(final.key, final.winner);
  assert.deepEqual(playoffs.runPartialBracketScenario(prob, { forced, rounds }), full);
});

// ------------------------------------------------------------------ playoff Pick'Em cards

test("cards and outcomes are the same 128 brackets; picks must follow the bracket", () => {
  assert.deepEqual(playoffs.decodeBracket(0), [0, 3, 1, 2, 0, 1, 0]);
  assert.deepEqual(playoffs.decodeBracket(127), [7, 4, 6, 5, 4, 5, 5]);
  const all = new Set(Array.from({ length: 128 }, (_, c) => playoffs.decodeBracket(c).join(",")));
  assert.equal(all.size, 128);
  assert.equal(playoffs.cardCode([0, 3, 1, 2, 0, 1, 0]), 0);
  assert.equal(playoffs.isPlayoffCardValid([0, 3, 1, 2, 7, 1, 0]), false, "semifinal pick not among the quarterfinal picks");
  // Changing a quarterfinal pick clears later picks built on it.
  let card = [0, 3, 1, 2, 0, 1, 0];
  card = playoffs.setPlayoffPick(card, 0, 7);
  assert.deepEqual(card, [7, 3, 1, 2, -1, 1, -1]);
  card = playoffs.setPlayoffPick(card, 4, 3);
  assert.deepEqual(card, [7, 3, 1, 2, 3, 1, -1]);
});

test("outcome codes match the simulated brackets", () => {
  const prob = probAt(0.5);
  const rng = engine.mulberry32(9);
  for (let s = 0; s < 300; s++) {
    const trace = [];
    const r = playoffs.playBracket(prob, () => rng(), { trace });
    const code = playoffs.outcomeCode(r.reach, 0);
    const real = trace.map((t) => t.winner);
    assert.deepEqual(playoffs.decodeBracket(code), real);
  }
});

test("playoff card goals on hand-built outcomes", () => {
  // Card: favourites everywhere, champion seed 1.
  const card = playoffs.decodeBracket(0);
  const hist = new Float64Array(128);
  hist[0] = 1;                            // exactly the card: 4 QF, 2 SF, champion
  hist[1] = 1;                            // seed 8 beats seed 1: 3 QF right, SF0 and final wrong (seed 1 out)
  hist[0b0000011] = 2;                    // seeds 8 and 5 win: 2 QF right, SF1 right, champion wrong
  const s = playoffs.playoffCardStats(card, hist);
  assert.equal(s.qf2, 1);
  assert.equal(s.sf1, 1);
  assert.equal(s.champ, 0.25);
  assert.equal(s.all, 0.25);
  assert.equal(s.expected, (7 + (3 + 1) + 2 * (2 + 1)) / 4);
  const h = playoffs.playoffHits(card, 1);
  assert.deepEqual(h, { qf: 3, sf: 1, champ: 0 });
});

test("exhaustive Maximize beats or ties every card for each goal", () => {
  const count = 20000, codes = new Uint8Array(count * 8);
  playoffs.simulateBracket(probAt(0.5), count, engine.mulberry32(21), codes, 0);
  const hist = playoffs.outcomeHistogram(codes, count);
  for (const [goal, metric] of [["all", "all"], ["champ", "champ"], ["exp", "expected"]]) {
    const best = playoffs.playoffCardStats(playoffs.bestPlayoffCard(hist, goal), hist)[metric];
    for (let c = 0; c < 128; c++) assert.ok(best >= playoffs.playoffCardStats(playoffs.decodeBracket(c), hist)[metric] - 1e-12, `${goal} vs card ${c}`);
  }
  const champCard = playoffs.bestPlayoffCard(hist, "champ");
  const titles = playoffs.tallyReach(codes, count).map((c) => c[3]);
  assert.equal(champCard[6], titles.indexOf(Math.max(...titles)), "champion pick = most likely champion");
});

test("decided playoff picks from real results", () => {
  const card = [0, 3, 1, 2, 0, 1, 0];
  const fixed = new Map([[engine.matchKey(1, 0, 7), 7], [engine.matchKey(1, 3, 4), 3]]);
  assert.deepEqual(playoffs.playoffPickStatus(card, fixed), ["wrong", "correct", "open", "open", "wrong", "open", "wrong"]);
});

test("a playoff card is busted once any of the three goals is out of reach", () => {
  const o = "open", c = "correct", w = "wrong";
  assert.equal(playoffs.isPlayoffCardBusted([o, o, o, o, o, o, o]), false);
  assert.equal(playoffs.isPlayoffCardBusted([w, w, c, o, o, o, o]), false, "two quarterfinals can still come right");
  assert.equal(playoffs.isPlayoffCardBusted([w, w, w, o, o, o, o]), true, "at most one quarterfinal left");
  assert.equal(playoffs.isPlayoffCardBusted([c, c, o, o, w, w, o]), true, "no semifinal can come right");
  assert.equal(playoffs.isPlayoffCardBusted([c, c, o, o, c, o, w]), true, "champion pick lost");
});

test("a playoff card clinches only when all three goals are confirmed", () => {
  const o = "open", c = "correct", w = "wrong";
  assert.equal(playoffs.isPlayoffCardClinched([c, c, w, w, c, w, c]), true);
  assert.equal(playoffs.isPlayoffCardClinched([c, o, w, w, c, w, c]), false);
  assert.equal(playoffs.isPlayoffCardClinched([c, c, w, w, o, w, c]), false);
  assert.equal(playoffs.isPlayoffCardClinched([c, c, w, w, c, w, o]), false);
});
