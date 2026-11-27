"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../js/engine.js");
const model = require("../js/model.js");
const picks = require("../js/picks.js");

global.self = global;
require("../events/singapore-2026-stage2.js");
const event = self.MajorEvents[0];

const N = 16;
const m = model.buildModel(event.teams);

// ------------------------------------------------------------------ model

test("VRS conversion follows Valve's Glicko formula (400 pts ~ 90%, 100 pts ~ 64%)", () => {
  const perPoint = (Math.LN10 * model.GLICKO_G) / 400;
  assert.ok(Math.abs(model.GLICKO_G - 0.9728) < 1e-3);
  assert.ok(Math.abs(model.logistic(400 * perPoint) - 0.904) < 2e-3);
  assert.ok(Math.abs(model.logistic(100 * perPoint) - 0.636) < 2e-3);
});

test("probabilities are symmetric and in (0,1)", () => {
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
    assert.ok(Math.abs(m.prob[a][b] + m.prob[b][a] - 1) < 1e-12);
    assert.ok(m.prob[a][b] > 0 && m.prob[a][b] < 1);
  }
});

test("vrsWeight = 1 ignores HLTV, vrsWeight = 0 ignores VRS", () => {
  const vrsOnly = model.buildModel(event.teams, { vrsWeight: 1 }, new Array(N).fill(0));
  const hltvOnly = model.buildModel(event.teams, { vrsWeight: 0 }, new Array(N).fill(0));
  vrsOnly.strength.forEach((s, i) => assert.ok(Math.abs(s - vrsOnly.vrsNats[i]) < 1e-12));
  hltvOnly.strength.forEach((s, i) => assert.ok(Math.abs(s - hltvOnly.hltvNats[i]) < 1e-12));
  // NAVI (VRS 1764) should beat FlyQuest (1372) with both signals
  const navi = event.teams.findIndex((t) => t.name === "NAVI");
  const fly = event.teams.findIndex((t) => t.name === "FlyQuest");
  assert.ok(vrsOnly.prob[navi][fly] > 0.8 && hltvOnly.prob[navi][fly] > 0.8);
});

test("Elo adjustment of +100 raises win chance like a 100-pt Elo gap", () => {
  const base = model.buildModel(event.teams, {}, new Array(N).fill(0));
  const adj = new Array(N).fill(0); adj[0] = 100;
  const bumped = model.buildModel(event.teams, {}, adj);
  const d = bumped.strength[0] - base.strength[0];
  assert.ok(Math.abs(model.natsToElo(d) - 100) < 1e-9);
});

test("auto-calibrated HLTV scale is in the same ballpark as VRS-implied scale", () => {
  const s = model.calibrateHltvScale(event.teams);
  assert.ok(s > 0.4 && s < 0.9, "scale = " + s);
});

test("Bo3 amplifies favourites and is symmetric", () => {
  for (const p of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const s = engine.seriesProb(p);
    assert.ok(Math.abs(s + engine.seriesProb(1 - p) - 1) < 1e-12);
    if (p > 0.5) assert.ok(s > p); else if (p < 0.5) assert.ok(s < p);
  }
});

// ------------------------------------------------------------------ Swiss

function run(seed) {
  const trace = [];
  const rng = engine.mulberry32(seed);
  const res = engine.playSwiss(m.prob, () => rng(), { trace });
  return { trace, ...res };
}

test("every bracket ends with 8 qualified / 8 eliminated and the standard finish counts", () => {
  for (let seed = 1; seed <= 500; seed++) {
    const { finish } = run(seed);
    const counts = new Array(6).fill(0);
    finish.forEach((f) => counts[f]++);
    assert.deepEqual(counts, [2, 3, 3, 3, 3, 2], "seed " + seed);
  }
});

test("a stage always has 8, 8, 8, 6 and 3 matches per round (33 in total)", () => {
  const { trace } = run(7);
  const perRound = [1, 2, 3, 4, 5].map((r) => trace.filter((x) => x.round === r).length);
  assert.deepEqual(perRound, [8, 8, 8, 6, 3]);
  assert.equal(trace.length, 33);
});

test("no rematches, only equal records meet, round 1 is seed i vs i+8", () => {
  for (let seed = 1; seed <= 500; seed++) {
    const { trace } = run(seed);
    const played = new Set();
    for (const x of trace) {
      const pair = Math.min(x.a, x.b) + "-" + Math.max(x.a, x.b);
      assert.ok(!played.has(pair), `rematch ${pair} seed ${seed}`);
      played.add(pair);
    }
    trace.filter((x) => x.round === 1).forEach((x, i) => assert.deepEqual([x.a, x.b], [i, i + 8]));
  }
});

test("Bo3 is used exactly for advancement / elimination matches", () => {
  const { trace } = run(11);
  for (const x of trace) {
    const [w, l] = x.record.split("–").map(Number);
    assert.equal(x.bo3, w === 2 || l === 2, x.record);
  }
});

test("pairing: rounds 2-3 high vs low; rounds 4-5 follow the priority table", () => {
  const opp = Array.from({ length: 6 }, () => []);
  assert.deepEqual(engine.pairGroup([0, 1, 2, 3, 4, 5], opp, 4), [[0, 5], [1, 4], [2, 3]]);
  assert.deepEqual(engine.pairGroup([0, 1, 2, 3, 4, 5, 6, 7], Array.from({ length: 8 }, () => []), 2), [[0, 7], [1, 6], [2, 5], [3, 4]]);
  // 1 has already met 6 -> next priority row is 1v6 blocked, so row 3 (1v5 2v6 3v4)
  const opp2 = Array.from({ length: 6 }, () => []);
  opp2[0].push(5); opp2[5].push(0);
  assert.deepEqual(engine.pairGroup([0, 1, 2, 3, 4, 5], opp2, 5), [[0, 4], [1, 5], [2, 3]]);
});

test("fixed forced result overrides the draw and keeps unrelated matches stable", () => {
  const prob = m.prob;
  const base = engine.runScenario(prob, { seed: 42 });
  const first = base.trace[0];
  const flip = first.winner === first.a ? first.b : first.a;
  const forced = new Map([[first.key, flip]]);
  const changed = engine.runScenario(prob, { seed: 42, forced });
  assert.equal(changed.trace[0].winner, flip);
  // The other seven round-1 matches are untouched
  for (let i = 1; i < 8; i++) assert.equal(changed.trace[i].winner, base.trace[i].winner);
});

test("chalk mode: favourites always win", () => {
  const { trace } = engine.runScenario(m.prob, { mode: "chalk" });
  for (const x of trace) assert.equal(x.winner, x.chance >= 0.5 ? x.a : x.b);
});

// ----------------------------------------------------- Monte Carlo sanity

const TOTAL = 20000;
const codes = new Uint8Array(TOTAL * N);
engine.simulateBatch(m.prob, TOTAL, engine.mulberry32(123), codes, 0);
const counts = engine.tally(codes, N, TOTAL);

test("expected finishes sum to the Swiss totals", () => {
  const expected = [2, 3, 3, 3, 3, 2];
  for (let c = 0; c < 6; c++) {
    const sum = counts.reduce((acc, row) => acc + row[c] / TOTAL, 0);
    assert.ok(Math.abs(sum - expected[c]) < 1e-9, `finish ${c}: ${sum}`);
  }
});

test("stronger teams qualify more often", () => {
  const qual = counts.map((r) => (r[0] + r[1] + r[2]) / TOTAL);
  const order = [...Array(N).keys()].sort((a, b) => m.strength[b] - m.strength[a]);
  assert.ok(qual[order[0]] > qual[order[N - 1]] + 0.5);
  // Top-3 by strength average clearly above the bottom-3
  const avg = (ix) => ix.reduce((s, i) => s + qual[i], 0) / ix.length;
  assert.ok(avg(order.slice(0, 3)) > avg(order.slice(-3)) + 0.4);
});

test("simulation is deterministic for a given seed", () => {
  const again = new Uint8Array(500 * N);
  const again2 = new Uint8Array(500 * N);
  engine.simulateBatch(m.prob, 500, engine.mulberry32(5), again, 0);
  engine.simulateBatch(m.prob, 500, engine.mulberry32(5), again2, 0);
  assert.deepEqual(again, again2);
});

// ------------------------------------------------------------------ Pick'Em

test("hit distribution matches a direct count and the DP card beats a naive card", () => {
  const P = picks.slotProbabilities(counts, TOTAL);
  const best = picks.bestExpectedCard(P);
  assert.deepEqual(best.map((s) => s.length), [2, 6, 2]);
  assert.ok(picks.isCardValid(best));
  const flat = picks.flattenCard(best);
  const dist = picks.hitDistribution(codes, N, TOTAL, flat);
  assert.equal(dist.reduce((a, b) => a + b, 0), TOTAL);
  const stats = picks.cardStats(dist, TOTAL, 5);
  const analytic = flat.reduce((s, [t, slot]) => s + P[t][slot], 0);
  assert.ok(Math.abs(stats.expected - analytic) < 1e-9);

  const nameToIdx = Object.fromEntries(event.teams.map((t, i) => [t.name, i]));
  for (const card of event.cards) {
    const slots = [card.threeZero, card.advance, card.zeroThree].map((s) => s.map((n) => nameToIdx[n]));
    const cs = picks.cardStats(picks.hitDistribution(codes, N, TOTAL, picks.flattenCard(slots)), TOTAL, 5);
    assert.ok(stats.expected >= cs.expected - 1e-9, card.name);
  }
});

test("threshold optimiser never does worse than its starting card", () => {
  const P = picks.slotProbabilities(counts, TOTAL);
  const start = picks.bestExpectedCard(P);
  const opt = picks.optimizeCard(codes, N, TOTAL, start, 6, 5000);
  assert.ok(picks.isCardValid(opt));
  const f = (slots) => picks.cardStats(picks.hitDistribution(codes, N, 5000, picks.flattenCard(slots)), 5000, 6).pAtLeast;
  assert.ok(f(opt) >= f(start) - 1e-12);
});

// ------------------------------------------- correlation / stress-test tools

test("round-1 bitmask matches the traced round-1 winners", () => {
  for (let seed = 1; seed <= 100; seed++) {
    const rng = engine.mulberry32(seed);
    const trace = [];
    const { round1 } = engine.playSwiss(m.prob, () => rng(), { trace });
    trace.filter((x) => x.round === 1).forEach((x, k) => assert.equal((round1 >> k) & 1, x.winner === x.a ? 1 : 0));
  }
});

test("round-1 conditional probabilities average back to the unconditional one", () => {
  const T = 30000, c = new Uint8Array(T * N), r1 = new Uint8Array(T);
  engine.simulateBatch(m.prob, T, engine.mulberry32(77), c, 0, r1);
  const nameToIdx = Object.fromEntries(event.teams.map((t, i) => [t.name, i]));
  const card = event.cards[1];
  const slots = [card.threeZero, card.advance, card.zeroThree].map((s) => s.map((n) => nameToIdx[n]));
  const { base, rows } = picks.round1Conditional(c, N, T, r1, slots, 5);
  for (const r of rows) {
    const mix = r.pWin * r.whenWin + (1 - r.pWin) * r.whenLose;
    assert.ok(Math.abs(mix - base) < 1e-9);
    // P(win R1) agrees with the model
    assert.ok(Math.abs(r.pWin - m.prob[r.team][r.opponent]) < 0.02);
  }
});

test("paired difference is antisymmetric and zero for identical cards", () => {
  const nameToIdx = Object.fromEntries(event.teams.map((t, i) => [t.name, i]));
  const toSlots = (card) => [card.threeZero, card.advance, card.zeroThree].map((s) => s.map((n) => nameToIdx[n]));
  const [A, B] = event.cards.map(toSlots);
  const ab = picks.pairedDifference(codes, N, TOTAL, A, B, 5), ba = picks.pairedDifference(codes, N, TOTAL, B, A, 5);
  assert.ok(Math.abs(ab.diff + ba.diff) < 1e-12);
  assert.ok(Math.abs(ab.se - ba.se) < 1e-12);
  assert.equal(picks.pairedDifference(codes, N, TOTAL, A, A, 5).diff, 0);
});

test("optimiser uses incremental scoring that agrees with a direct count", () => {
  const P = picks.slotProbabilities(counts, TOTAL);
  const start = picks.bestExpectedCard(P);
  const opt = picks.optimizeCard(codes, N, TOTAL, start, 5, TOTAL, [], 2);
  const f = (slots) => picks.cardStats(picks.hitDistribution(codes, N, TOTAL, picks.flattenCard(slots)), TOTAL, 5);
  assert.ok(picks.isCardValid(opt));
  assert.ok(f(opt).pAtLeast >= f(start).pAtLeast - 1e-12);
});
