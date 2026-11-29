const test = require("node:test");
const assert = require("node:assert/strict");
const { rankRatingScores } = require("../js/model.js");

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
