"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../js/engine.js");
const model = require("../js/model.js");
const picks = require("../js/picks.js");

global.self = global;
require("../events/singapore-2026.js");
const event = require("../js/events.js").stageView(self.MajorEvents[0], "stage-2");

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

  for (const card of event.cards) {
    const cs = picks.cardStats(picks.hitDistribution(codes, N, TOTAL, picks.flattenCard(card.slots)), TOTAL, 5);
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

// ------------------------------------------- optimiser

test("optimiser uses incremental scoring that agrees with a direct count", () => {
  const P = picks.slotProbabilities(counts, TOTAL);
  const start = picks.bestExpectedCard(P);
  const opt = picks.optimizeCard(codes, N, TOTAL, start, 5, TOTAL, [], 2);
  const f = (slots) => picks.cardStats(picks.hitDistribution(codes, N, TOTAL, picks.flattenCard(slots)), TOTAL, 5);
  assert.ok(picks.isCardValid(opt));
  assert.ok(f(opt).pAtLeast >= f(start).pAtLeast - 1e-12);
});

// ------------------------------------------------------------------ VRS-weight sweep tools

test("bracketHits agrees with hitDistribution and pairedLead is exact on the same brackets", () => {
  const count = 4000, codes = new Uint8Array(count * N);
  engine.simulateBatch(m.prob, count, engine.mulberry32(9), codes, 0);
  const counts = engine.tally(codes, N, count);
  const cardA = picks.flattenCard(picks.bestExpectedCard(picks.slotProbabilities(counts, count)));
  const cardB = picks.flattenCard([[15, 14], [0, 1, 2, 3, 4, 5], [6, 7]]);
  const hA = picks.bracketHits(codes, N, count, cardA), hB = picks.bracketHits(codes, N, count, cardB);
  const dist = picks.hitDistribution(codes, N, count, cardA);
  dist.forEach((c, k) => assert.equal(c, hA.filter((h) => h === k).length));
  const pA = hA.filter((h) => h >= 5).length / count, pB = hB.filter((h) => h >= 5).length / count;
  const lead = picks.pairedLead(hA, hB, 5);
  assert.ok(Math.abs(lead.diff - (pA - pB)) < 1e-12);
  assert.ok(lead.se > 0 && lead.se < 0.02);
  assert.equal(picks.pairedLead(hA, hA, 5).se, 0);
  const eLead = picks.pairedLead(hA, hB);
  assert.ok(Math.abs(eLead.diff - (hA.reduce((s, h) => s + h, 0) - hB.reduce((s, h) => s + h, 0)) / count) < 1e-12);
});

// ------------------------------------------------------------------ series rules and real results

test("seriesProb matches the closed forms for Bo1, Bo3 and Bo5", () => {
  for (const p of [0.1, 0.35, 0.5, 0.6, 0.9]) {
    const q = 1 - p;
    assert.ok(Math.abs(engine.seriesProb(p, 1) - p) < 1e-12);
    assert.ok(Math.abs(engine.seriesProb(p, 3) - p * p * (3 - 2 * p)) < 1e-12);
    assert.ok(Math.abs(engine.seriesProb(p, 5) - p ** 3 * (1 + 3 * q + 6 * q * q)) < 1e-12);
    assert.ok(Math.abs(engine.seriesProb(p) - engine.seriesProb(p, 3)) < 1e-12);
  }
  assert.ok(Math.abs(engine.seriesProb(0.6, 5) - 0.68256) < 1e-9);
});

test("series rule: deciders-bo3 vs all-bo3", () => {
  const rng = engine.mulberry32(5);
  const draw = () => rng();
  const deciders = [], allBo3 = [];
  engine.playSwiss(m.prob, draw, { trace: deciders });
  engine.playSwiss(m.prob, draw, { trace: allBo3, series: "all-bo3" });
  for (const t of deciders) {
    const [w, l] = t.record.split("–").map(Number);
    assert.equal(t.bo, w === 2 || l === 2 ? 3 : 1);
  }
  assert.ok(allBo3.every((t) => t.bo === 3));
  assert.ok(allBo3.filter((t) => t.round === 1).every((t) => Math.abs(t.chance - engine.seriesProb(m.prob[t.a][t.b], 3)) < 1e-12));
  assert.throws(() => engine.playSwiss(m.prob, draw, { series: "bo7-everything" }), /Unknown series rule/);
});

test("fixed results are kept in every simulated bracket and stay valid Swiss brackets", () => {
  // Real results = the first three rounds of one sampled bracket.
  const base = engine.runScenario(m.prob, { seed: 77, mode: "random" });
  const fixed = new Map(base.trace.filter((t) => t.round <= 3).map((t) => [t.key, t.winner]));
  assert.equal(fixed.size, 24);
  const zeroThree = [...Array(N).keys()].filter((t) => base.trace.filter((x) => x.round <= 3 && (x.a === t || x.b === t)).every((x) => x.winner !== t));
  assert.equal(zeroThree.length, 2);

  const rng = engine.mulberry32(3);
  const draw = () => rng();
  for (let s = 0; s < 300; s++) {
    const trace = [];
    const r = engine.playSwiss(m.prob, draw, { trace, fixed });
    for (const [key, winner] of fixed) {
      const match = trace.find((t) => t.key === key);
      assert.ok(match, "fixed match " + key + " was paired");
      assert.equal(match.winner, winner);
      assert.equal(match.fixed, true);
    }
    assert.deepEqual([1, 2, 3, 4, 5].map((rd) => trace.filter((t) => t.round === rd).length), [8, 8, 8, 6, 3]);
    const finishCounts = [0, 0, 0, 0, 0, 0];
    r.finish.forEach((c) => finishCounts[c]++);
    assert.deepEqual(finishCounts, [2, 3, 3, 3, 3, 2]);
    for (const t of zeroThree) assert.equal(r.finish[t], 5);
  }

  const count = 2000, codes = new Uint8Array(count * N);
  engine.simulateBatch(m.prob, count, engine.mulberry32(9), codes, 0, { fixed });
  const counts = engine.tally(codes, N, count);
  for (const t of zeroThree) assert.equal(counts[t][5], count);
});

test("fixed results take precedence over what-if pins", () => {
  const key = engine.matchKey(1, 0, 8);
  const scen = engine.runScenario(m.prob, { mode: "chalk", fixed: new Map([[key, 8]]), forced: new Map([[key, 0]]) });
  const match = scen.trace.find((t) => t.key === key);
  assert.equal(match.winner, 8);
  assert.equal(match.fixed, true);
});

test("partial Swiss starts with unselected seeded fixtures and no finish codes", () => {
  const { trace, wins, losses, finish, openRound } = engine.runPartialScenario(m.prob, { series: "all-bo3" });
  assert.equal(openRound, 1);
  assert.equal(finish, null);
  assert.deepEqual(wins, new Int8Array(N));
  assert.deepEqual(losses, new Int8Array(N));
  assert.equal(trace.length, 8);
  trace.forEach((match, a) => {
    const b = a + 8;
    assert.deepEqual(match, {
      round: 1, key: engine.matchKey(1, a, b), a, b, winner: null,
      chance: engine.seriesProb(m.prob[a][b], 3), bo: 3, bo3: true, fixed: false, record: "0–0",
    });
  });
});

test("partial Swiss traces the whole open round but only advances when every winner is selected", () => {
  const base = engine.runScenario(m.prob, { seed: 11 });
  const [first, second] = base.trace;
  const round2 = base.trace.find((t) => t.round === 2);
  const fixed = new Map([[first.key, first.winner]]);
  const conflictingPin = first.winner === first.a ? first.b : first.a;
  const forced = new Map([[first.key, conflictingPin], [round2.key, round2.winner]]);
  for (const t of base.trace.slice(2, 8)) forced.set(t.key, t.winner);
  const pins = [...forced];

  const partial = engine.runPartialScenario(m.prob, { fixed, forced });
  assert.equal(partial.openRound, 1);
  assert.equal(partial.finish, null);
  assert.deepEqual(partial.trace, base.trace.slice(0, 8).map((t) => ({
    ...t, winner: t === second ? null : t.winner, fixed: t === first,
  })));
  assert.equal(partial.wins.reduce((sum, w) => sum + w, 0), 7);
  assert.equal(partial.losses.reduce((sum, l) => sum + l, 0), 7);
  assert.equal(partial.wins[first.winner], 1);
  assert.deepEqual([...forced], pins, "the hidden round-2 pin is retained");
  assert.deepEqual([...fixed], [[first.key, first.winner]]);

  forced.set(second.key, second.winner);
  const advanced = engine.runPartialScenario(m.prob, { fixed, forced });
  assert.equal(advanced.openRound, 2);
  const full = engine.runScenario(m.prob, { fixed, forced });
  assert.deepEqual(advanced.trace, full.trace.slice(0, 16).map((t) => ({
    ...t, winner: t.round === 1 || t.key === round2.key ? t.winner : null,
  })));
});

test("partial Swiss matches the full engine through later-round pairings and final finish codes", () => {
  const series = "all-bo3";
  const full = engine.runScenario(m.prob, { seed: 7, series });
  const forced = new Map(full.trace.filter((t) => t.round <= 4).map((t) => [t.key, t.winner]));
  const partial = engine.runPartialScenario(m.prob, { forced, series });
  assert.equal(partial.openRound, 5);
  assert.equal(partial.finish, null);
  assert.deepEqual(partial.trace, full.trace.map((t) => ({ ...t, winner: t.round === 5 ? null : t.winner })));

  for (const t of full.trace.filter((t) => t.round === 5)) forced.set(t.key, t.winner);
  const { openRound, ...completed } = engine.runPartialScenario(m.prob, { forced, series });
  assert.equal(openRound, 6);
  assert.deepEqual(completed, full);
});

test("settleFixed keeps settled results and clears ones whose pairing changed", () => {
  const base = engine.runScenario(m.prob, { seed: 11, mode: "random" });
  const r1 = base.trace.filter((t) => t.round === 1), r2 = base.trace.filter((t) => t.round === 2);
  const fixed = new Map([...r1, ...r2].map((t) => [t.key, t.winner]));

  let res = engine.settleFixed(m.prob, fixed);
  assert.equal(res.kept.size, 16);
  assert.equal(res.removed, 0);
  assert.equal(res.openRound, 3);

  // Round-2 results without a complete round 1 cannot be settled.
  const partial = new Map(fixed);
  partial.delete(r1[0].key);
  res = engine.settleFixed(m.prob, partial);
  assert.equal(res.kept.size, 7);
  assert.equal(res.removed, 8);
  assert.equal(res.openRound, 1);

  // Flipping a round-1 result changes round-2 pairings: results on matches that no longer exist are cleared.
  const flipped = new Map(fixed);
  const m0 = r1[0];
  flipped.set(m0.key, m0.winner === m0.a ? m0.b : m0.a);
  res = engine.settleFixed(m.prob, flipped);
  const trace = [];
  engine.playSwiss(m.prob, () => 0, { trace, fixed: res.kept });
  const r2keys = new Set(trace.filter((t) => t.round === 2).map((t) => t.key));
  for (const key of res.kept.keys()) if (key.startsWith("2:")) assert.ok(r2keys.has(key));
  assert.equal(res.removed, 16 - res.kept.size);
  assert.ok(res.removed > 0, "some round-2 results no longer match a pairing");

  const done = engine.runScenario(m.prob, { seed: 4, mode: "random" });
  res = engine.settleFixed(m.prob, new Map(done.trace.map((t) => [t.key, t.winner])));
  assert.equal(res.kept.size, 33);
  assert.equal(res.openRound, 6);
});

test("pickStatus decides picks from real records", () => {
  const ps = picks.pickStatus;
  // 3–0 slot
  assert.equal(ps(0, 0, 0), "open"); assert.equal(ps(0, 2, 0), "open"); assert.equal(ps(0, 3, 0), "correct"); assert.equal(ps(0, 2, 1), "wrong");
  // advance slot
  assert.equal(ps(1, 2, 0), "open"); assert.equal(ps(1, 3, 0), "wrong"); assert.equal(ps(1, 3, 1), "correct"); assert.equal(ps(1, 3, 2), "correct");
  assert.equal(ps(1, 2, 2), "open"); assert.equal(ps(1, 1, 3), "wrong"); assert.equal(ps(1, 0, 1), "open");
  // 0–3 slot
  assert.equal(ps(2, 0, 2), "open"); assert.equal(ps(2, 0, 3), "correct"); assert.equal(ps(2, 1, 0), "wrong");
  // every final record agrees with SLOT_HIT
  const finals = [[3, 0], [3, 1], [3, 2], [2, 3], [1, 3], [0, 3]];
  finals.forEach(([w, l], code) => [0, 1, 2].forEach((slot) =>
    assert.equal(ps(slot, w, l), picks.SLOT_HIT[slot][code] ? "correct" : "wrong")));
  const wins = new Array(16).fill(0), losses = new Array(16).fill(0);
  wins[0] = 3; losses[5] = 1; wins[9] = 1;
  const prog = picks.cardProgress([[0, 5], [1, 2, 3, 4, 6, 7], [8, 9]], wins, losses);
  assert.deepEqual(prog, { correct: 1, wrong: 2, open: 7 });
});

test("a Swiss card is busted when right plus open picks fall below the target", () => {
  assert.equal(picks.isCardBusted({ correct: 2, wrong: 6, open: 2 }, 5), true);
  assert.equal(picks.isCardBusted({ correct: 3, wrong: 5, open: 2 }, 5), false);
  assert.equal(picks.isCardBusted({ correct: 0, wrong: 0, open: 10 }, 5), false);
  assert.equal(picks.isCardBusted({ correct: 5, wrong: 5, open: 0 }, 5), false, "already reached");
  assert.equal(picks.isCardBusted({ correct: 5, wrong: 3, open: 2 }, 8), true, "follows the chosen target");
});
