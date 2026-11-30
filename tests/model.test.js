const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { DEFAULT_SETTINGS, buildModel, rankRatingScores, upsetPreviewPair, upsetPreviewCurve } = require("../js/model.js");
const { effectiveAdjusts, stageView, validateEvent } = require("../js/events.js");

test("rating ranks use each system's raw points without changing seed order", () => {
  const teams = [
    { key: "a", vrs: 1500, hltv: 280, adjust: 900 },
    { key: "b", vrs: 1800, hltv: 200 },
    { key: "c", vrs: 1700, hltv: 370 },
    { key: "d", vrs: 1800, hltv: 280 },
  ];
  assert.deepEqual(rankRatingScores(teams, "vrs"), { order: [1, 3, 2, 0], ranks: [4, 1, 3, 1] });
  assert.deepEqual(rankRatingScores(teams, "hltv"), { order: [2, 0, 3, 1], ranks: [2, 4, 1, 2] });
  assert.deepEqual(teams.map(({ key }) => key), ["a", "b", "c", "d"]);
});

test("Upsets preview uses the top two raw VRS teams in each Singapore stage", () => {
  const context = { self: {} };
  runInNewContext(readFileSync(require.resolve("../events/singapore-2026.js"), "utf8"), context);
  const event = validateEvent(structuredClone(context.self.MajorEvents[0]));
  assert.deepEqual(upsetPreviewPair(stageView(event, "stage-1").teams), ["parivision", "liquid"]);
  assert.deepEqual(upsetPreviewPair(stageView(event, "stage-2").teams), ["navi", "the-mongolz"]);
});

const previewTeams = Object.freeze([
  { key: "third", vrs: 1250, hltv: 75, adjust: 200 },
  { key: "first", vrs: 1800, hltv: 800 },
  { key: "second", vrs: 1800, hltv: 420 },
  { key: "fourth", vrs: 950, hltv: 30 },
].map(Object.freeze));

test("Upsets preview breaks VRS ties by seed order and needs two rated teams", () => {
  assert.deepEqual(upsetPreviewPair(previewTeams), ["first", "second"]);
  assert.equal(upsetPreviewPair([]), null);
  assert.equal(upsetPreviewPair(previewTeams.slice(0, 1)), null);
  assert.equal(upsetPreviewPair([{ ...previewTeams[0], vrs: null }, ...previewTeams.slice(1)]), null);
});

test("Upsets curve matches the full blended Bo1 for all slider steps without randomness or mutation", (t) => {
  const random = t.mock.method(Math, "random", () => assert.fail("preview must not consume randomness"));
  const adjusts = Object.freeze(effectiveAdjusts(previewTeams, { first: 200, second: 120 }, { first: -70 }));
  assert.deepEqual(adjusts, [200, -70, 120, 0]);
  const pair = Object.freeze([1, 2]);
  const domain = Object.freeze({ min: 250, max: 900, step: 10 });
  const curves = [];
  for (const settings of [
    { ...DEFAULT_SETTINGS, vrsWeight: 0.25, vrsScale: 405 },
    { ...DEFAULT_SETTINGS, vrsWeight: 0.25, hltvScaleMode: "manual", hltvScaleManual: 1.2 },
    { ...DEFAULT_SETTINGS, vrsWeight: 1 },
  ].map(Object.freeze)) {
    const samples = upsetPreviewCurve(previewTeams, settings, adjusts, pair, domain);
    assert.deepEqual(samples.map(({ scale }) => scale), Array.from({ length: 66 }, (_, i) => 250 + 10 * i));
    for (const { scale, a, b } of samples) {
      const model = buildModel(previewTeams, { ...settings, vrsScale: scale }, adjusts);
      assert.equal(a, model.prob[1][2]);
      assert.equal(b, 1 - a);
      assert.ok(Math.abs(b - model.prob[2][1]) < 1e-15);
    }
    const valve = samples[15];
    assert.notEqual(valve.a, buildModel(previewTeams, { ...settings, vrsScale: 400 }).prob[1][2]);
    curves.push(samples);
  }
  const [auto, manual, vrsOnly] = curves;
  const pairOnly = buildModel(previewTeams.slice(1, 3), { ...DEFAULT_SETTINGS, vrsWeight: 0.25 }, adjusts.slice(1, 3));
  assert.notEqual(auto[15].a, pairOnly.prob[0][1], "auto calibration must include the rest of the stage");
  assert.ok(auto[0].a > 0.5 && auto.at(-1).a < 0.5, "favorite reversal keeps the same first team");
  assert.notEqual(manual[15].a, auto[15].a);
  assert.notEqual(manual[15].a, vrsOnly[15].a);
  assert.equal(random.mock.callCount(), 0);
});
