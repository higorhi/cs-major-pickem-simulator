"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../js/engine.js");
const model = require("../js/model.js");
const events = require("../js/events.js");
const backtest = require("../js/backtest.js");

test("scores on a hand-computed two-match example", () => {
  // Winner of match 1 had 0.8, winner of match 2 had 0.3 (an upset).
  const s = backtest.scoreChances([0.8, 0.3]);
  assert.equal(s.n, 2);
  assert.ok(Math.abs(s.logLoss - (-Math.log(0.8) - Math.log(0.3)) / 2) < 1e-12); // ≈ 0.7136
  assert.ok(Math.abs(s.logLoss - 0.71356) < 1e-4);
  assert.ok(Math.abs(s.brier - (0.04 + 0.49) / 2) < 1e-12);                       // 0.265
  assert.equal(s.favouriteRate, 0.5);
  assert.equal(backtest.scoreChances([0.5]).favouriteRate, 0.5);
});

test("winner chances use the series length actually played", () => {
  const prob = [[0.5, 0.6], [0.4, 0.5]];
  const chances = backtest.winnerChances([{ a: 0, b: 1, winner: 0, bo: 1 }, { a: 0, b: 1, winner: 1, bo: 3 }], prob);
  assert.ok(Math.abs(chances[0] - 0.6) < 1e-12);
  assert.ok(Math.abs(chances[1] - engine.seriesProb(0.4, 3)) < 1e-12);
});

test("Singapore Stage 1: pre-stage snapshot, 33 real matches scored at every weight", () => {
  global.self = global;
  self.MajorEvents = [];
  delete require.cache[require.resolve("../events/singapore-2026.js")];
  require("../events/singapore-2026.js");
  const event = events.validateEvent(self.MajorEvents[0]);
  const view = events.officialStageView(event, "stage-1");
  assert.equal(backtest.snapshotIsPreStage(view), true);
  assert.equal(backtest.snapshotIsPreStage({ ...view, ratingsAsOf: { vrs: "2026-11-24", hltv: "2026-11-23" } }), false);
  const matches = backtest.realMatches(view);
  assert.equal(matches.length, 33);
  assert.deepEqual(matches.map((m) => m.bo).filter((b) => b === 3).length, 13); // 4 in round 3, 6 in round 4, 3 in round 5
  for (const w of [0, 0.25, 0.5, 0.75, 1]) {
    const prob = model.buildModel(view.teams, { ...model.DEFAULT_SETTINGS, vrsWeight: w }, view.teams.map(() => 0)).prob;
    const s = backtest.scoreChances(backtest.winnerChances(matches, prob));
    assert.equal(s.n, 33);
    assert.ok(s.logLoss > 0.4 && s.logLoss < 1.0, `log loss at ${w}: ${s.logLoss}`);
    assert.ok(s.brier > 0.1 && s.brier < 0.35);
  }
});

test("Singapore form and Upsets use only verified prior results", () => {
  const context = { self: {} };
  require("node:vm").runInNewContext(require("node:fs").readFileSync(require.resolve("../events/singapore-2026.js"), "utf8"), context);
  const event = structuredClone(context.self.MajorEvents[0]);
  const s1 = events.officialStageView(event, "stage-1");
  const s2 = events.officialStageView(event, "stage-2");
  assert.deepEqual(s2.qualifiers, event.stages[2].seeds.slice(8));
  assert.equal(s1.results.size, 33);
  assert.equal(s2.results.size, 33);
  assert.equal(events.resolveEvent(event).get("stage-1").results.size, 0);
  assert.equal(events.resolveEvent(event, () => []).get("stage-2").results.size, 0);
  assert.equal(events.resolveEvent(event, (id) => event.stages.find((stage) => stage.id === id).officialResults).get("stage-2").results.size, 33);
  const evidence = [s1, s2].map(model.officialModelEvidence);
  const search = { min: 250, max: 900, step: 10 };
  assert.equal(model.fitUpsets([], model.DEFAULT_SETTINGS, search), null);
  for (const history of [evidence.slice(0, 1), evidence]) {
    assert.ok(model.fitUpsets(history, model.DEFAULT_SETTINGS, search) >= search.min);
  }
  const manual = { ...model.DEFAULT_SETTINGS, hltvScaleMode: "manual", hltvScaleManual: 0.8 };
  assert.ok(model.fitUpsets(evidence, manual, search) >= search.min);
  assert.equal(model.fitUpsets(evidence, { ...manual, vrsWeight: 0 }, search), null);
  const form = model.fitMajorForm(evidence[1]);
  assert.equal(form.g2.wins, 3);
  assert.equal(form.fut.wins, 3);
  assert.notEqual(form.g2.expected, form.fut.expected);
  assert.notEqual(form.g2.elo, form.fut.elo);
  assert.ok(Object.values(form).every(({ elo }) => Math.abs(elo) <= 50));
  assert.ok(Math.abs(model.logistic(model.eloToNats(150)) - 0.70) < 0.01);
  assert.ok(Math.abs(require("../js/engine.js").seriesProb(model.logistic(model.eloToNats(150)), 3) - 0.79) < 0.01);
});
