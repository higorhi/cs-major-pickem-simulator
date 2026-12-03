const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { matchKey, playSwiss, runPartialScenario } = require("../js/engine.js");
const { flattenCard, hitsFor, SLOT_HIT } = require("../js/picks.js");
const { createSwissHypothesis } = require("../js/hypothesis.js");

const n = 16;
const prob = Array.from({ length: n }, () => Array(n).fill(0.5));
const seeds = ["FUT", "Nemiga", "G2", "1win", "NAVI", "Astralis", "The MongolZ", "MIBR",
  "FlyQuest", "NIP", "Liquid", "Eternal Fire", "PARIVISION", "Imperial", "Lynn Vision", "100 Thieves"];
const team = (name) => {
  const i = seeds.indexOf(name);
  assert.notEqual(i, -1, name);
  return i;
};
const slots = [["FUT", "The MongolZ"], ["1win", "G2", "Liquid", "NAVI", "Nemiga", "PARIVISION"],
  ["Imperial", "Lynn Vision"]].map((group) => group.map(team));
const card = flattenCard(slots);

function namedResults(round, results) {
  return results.split("; ").map((match) => {
    const [winner, loser] = match.split(" > ").map(team);
    return [matchKey(round, winner, loser), winner];
  });
}

// Frozen Singapore 2026 Stage 2 as supplied in the design, not the mutable event data.
const r1 = namedResults(1, "FUT > FlyQuest; NIP > Nemiga; G2 > Liquid; 1win > Eternal Fire; NAVI > PARIVISION; Astralis > Imperial; The MongolZ > Lynn Vision; 100 Thieves > MIBR");
const r2 = namedResults(2, "FUT > 100 Thieves; G2 > NIP; 1win > The MongolZ; Astralis > NAVI; Nemiga > Lynn Vision; MIBR > Imperial; FlyQuest > PARIVISION; Liquid > Eternal Fire");
const r3 = namedResults(3, "FUT > Astralis; G2 > 1win; NIP > MIBR; Nemiga > 100 Thieves; NAVI > Liquid; The MongolZ > FlyQuest; Eternal Fire > Lynn Vision; PARIVISION > Imperial");
const afterR3 = new Map([...r1, ...r2, ...r3]);
const r4 = namedResults(4, "Nemiga > 1win; NIP > NAVI; The MongolZ > Astralis; Eternal Fire > FlyQuest; MIBR > Liquid; 100 Thieves > PARIVISION");
const afterR4 = new Map([...afterR3, ...r4]);
const navKey = matchKey(4, team("NAVI"), team("NIP"));

function run(opts = {}) {
  const search = createSwissHypothesis({ n, fixed: afterR3, slots, target: 5, ...opts });
  assert.equal(search.result, undefined);
  let steps = 1;
  while (!search.step()) {
    assert.equal(search.result, undefined);
    assert.ok(++steps < 10000, "search did not terminate");
  }
  assert.equal(search.step(), true);
  assert.ok(steps > search.result.visited, "setup and scoring should not be done in one step");
  return search.result;
}

function matchShape({ round, a, b, winner, key, fixed, bo, bo3, record }) {
  return { round, a, b, winner, key, fixed, bo, bo3, record };
}

function replay(example, fixed, series, scoringCard = card) {
  const forced = new Map(example.trace.filter((match) => !match.fixed).map(({ key, winner }) => [key, winner]));
  const trace = [];
  const { finish } = playSwiss(prob, () => 0, { fixed, forced, trace, series });
  assert.equal(trace.length, 33);
  assert.deepEqual(trace.map(matchShape), example.trace.map(matchShape));
  assert.deepEqual(example.finish, finish);
  assert.equal(example.score, hitsFor(finish, scoringCard));
  assert.deepEqual(example.scoringPicks, scoringCard.filter(([t, slot]) => SLOT_HIT[slot][finish[t]]));
  assert.equal(trace.filter((match) => match.fixed).length, fixed.size);
  return trace;
}

// Independent traversal through the existing partial-scenario API keeps the
// Singapore coverage/proof checks separate from the search's own accounting.
function* engineLeaves(fixed, forced = new Map()) {
  const scenario = runPartialScenario(prob, { fixed, forced });
  const open = scenario.trace.find(({ winner }) => winner === null);
  if (!open) {
    yield scenario;
    return;
  }
  for (const winner of [open.a, open.b]) {
    forced.set(open.key, winner);
    yield* engineLeaves(fixed, forced);
  }
  forced.delete(open.key);
}

test("Singapore after R3: exhaust 512 paths, with 19 four-correct misses and a NAVI clinch", () => {
  const result = run();
  assert.equal(result.exhaustive, true);
  assert.equal(result.visited, 512);
  assert.deepEqual(result.counts, { hit: 493, miss: 19 });
  assert.deepEqual(result.statuses, { hit: "found", miss: "found" });
  assert.deepEqual(result.proofs.hit.map(({ key, winner }) => [key, winner]), [[navKey, team("NAVI")]]);
  assert.equal(result.proofs.miss, undefined);
  assert.deepEqual(result.conditions.hit.map((condition) => condition.map(({ a, b, winner }) =>
    [seeds[winner], seeds[winner === a ? b : a]])), [
    [["NAVI", "NIP"]],
    [["Nemiga", "1win"], ["PARIVISION", "100 Thieves"]],
    [["The MongolZ", "Astralis"], ["Liquid", "MIBR"]],
    [["Liquid", "MIBR"], ["PARIVISION", "100 Thieves"]],
  ]);
  assert.deepEqual(result.conditions.miss, []);
  assert.deepEqual(result.requirements.hit, []);
  assert.deepEqual(result.requirements.miss.map(({ key, winner }) => [key, winner]), [[navKey, team("NIP")]]);
  for (const example of Object.values(result.examples)) replay(example, afterR3, "deciders-bo3");
  assert.equal(result.examples.miss.score, 4);

  let total = 0, misses = 0, nipHits = 0, allMissWinners;
  const supports = result.conditions.hit.map(() => 0);
  for (const { trace, finish } of engineLeaves(afterR3)) {
    const { winner } = trace.find(({ key }) => key === navKey);
    const score = hitsFor(finish, card);
    total++;
    if (score < 5) {
      misses++;
      assert.equal(score, 4);
      assert.equal(winner, team("NIP"));
      const results = trace.filter((match) => !match.fixed).map(({ key, winner }) => `${key}:${winner}`);
      allMissWinners = allMissWinners ? allMissWinners.filter((result) => results.includes(result)) : results;
    } else if (winner === team("NIP")) nipHits++;
    result.conditions.hit.forEach((condition, index) => {
      if (!condition.every(({ key, winner }) => trace.some((match) => match.key === key && match.winner === winner))) return;
      assert.ok(score >= 5, "each listed guarantee covers only hits");
      supports[index]++;
    });
  }
  assert.equal(total, 512);
  assert.equal(misses, 19);
  assert.ok(nipHits > 0, "NIP winning does not guarantee a miss");
  assert.deepEqual(allMissWinners, [`${navKey}:${team("NIP")}`]);
  assert.ok(supports.every(Boolean), "each guarantee applies to legal completions");
});

test("both supplied Eternal Fire–Astralis variants independently replay as four-correct misses", () => {
  for (const last of ["Eternal Fire > Astralis", "Astralis > Eternal Fire"]) {
    const forced = new Map([...r4, ...namedResults(5, "MIBR > 1win; 100 Thieves > NAVI; " + last)]);
    const trace = [];
    const { finish } = playSwiss(prob, () => 0, { trace, fixed: afterR3, forced });
    assert.deepEqual(trace.filter(({ fixed }) => !fixed).map(({ key, winner }) => [key, winner]).sort(), [...forced].sort());
    assert.equal(hitsFor(finish, card), 4);
    const scoring = card.filter(([t, slot]) => SLOT_HIT[slot][finish[t]]);
    assert.deepEqual(scoring, [[team("FUT"), 0], [team("Nemiga"), 1], [team("Imperial"), 2], [team("Lynn Vision"), 2]]);
    assert.equal(finish[team("The MongolZ")], 1, "qualifies 3–1, not the picked 3–0");
  }
});

test("partial real R3 replays dynamic fixtures, fixed winners, both series rules, and finishes", () => {
  const fixed = new Map([...r1, ...r2, ...r3.slice(0, 7)]);
  for (const series of ["deciders-bo3", "all-bo3"]) {
    const result = run({ fixed, series });
    assert.equal(result.exhaustive, true);
    assert.equal(result.visited, 1024);
    assert.deepEqual(result.statuses, { hit: "found", miss: "found" });
    for (const example of Object.values(result.examples)) {
      const trace = replay(example, fixed, series);
      assert.equal(trace.filter((match) => match.round === 3 && !match.fixed).length, 1);
      assert.ok(trace.some((match) => match.bo === 1) === (series === "deciders-bo3"));
    }
  }
});

// Three independent final matches each offer exactly one additional correct
// pick, on top of the four already correct picks.
const finalMatches = runPartialScenario(prob, { fixed: afterR4 }).trace.filter(({ round }) => round === 5);
const finalSlots = [[team("FUT"), team("G2")], [...finalMatches.map(({ a }) => a), team("FlyQuest"), team("Liquid"), team("PARIVISION")],
  [team("Imperial"), team("Lynn Vision")]];
const final = (opts) => run({ fixed: afterR4, slots: finalSlots, ...opts });

test("prefer a single proof; show a joint pair only when both results are necessary", () => {
  const single = final({ target: 5 });
  assert.equal(single.proofs.hit.length, 1);
  assert.equal(single.proofs.hit[0].winner, finalMatches[0].a);
  assert.equal(single.conditions.hit.length, 3, "all three independent clinches, without redundant pairs");
  assert.equal(single.requirements.miss.length, 3, "all three winners are required to miss");
  assert.equal(single.proofs.miss, undefined, "a bust requires all three matches");

  const joint = final({ target: 6 });
  assert.deepEqual(joint.counts, { hit: 4, miss: 4 });
  for (const dir of ["hit", "miss"]) {
    assert.equal(joint.conditions[dir].length, 3, "all three distinct two-match alternatives");
    assert.deepEqual(joint.requirements[dir], [], "no exact result is common to the minimal pairs");
    const proof = joint.proofs[dir];
    assert.equal(proof.length, 2);
    assert.notEqual(proof[0].key, proof[1].key);
    for (const { key, a, b, winner, fixed } of proof) {
      assert.ok(finalMatches.some((match) => match.key === key));
      assert.equal(winner, dir === "hit" ? a : b);
      assert.equal(fixed, false);
    }
  }
});

test("bounded search proves progress bounds, not sampled correlations or unverified pairs", () => {
  const single = final({ target: 5, limit: 0 });
  assert.equal(single.visited, 0);
  assert.equal(single.exhaustive, false);
  assert.equal(single.proofs.hit.length, 1);
  assert.equal(single.proofs.miss, undefined);
  assert.deepEqual(single.statuses, { hit: "not-found", miss: "not-found" });

  assert.deepEqual(final({ target: 6, limit: 1 }).proofs, {}, "one leaf cannot disprove both constituent guarantees");
  const bounded = final({ target: 6, limit: 7 });
  assert.equal(bounded.exhaustive, false);
  assert.equal(bounded.visited, 7);
  assert.equal(bounded.requirements, null, "never infer common results from incomplete coverage");
  assert.deepEqual(bounded.statuses, { hit: "found", miss: "found" });
  assert.equal(bounded.proofs.hit.length, 2);
  assert.equal(bounded.proofs.miss.length, 2);

  const lucky = run({ limit: 1 });
  assert.equal(lucky.exhaustive, false);
  assert.equal(Object.keys(lucky.examples).length, 1);
  assert.deepEqual(lucky.proofs, {});
  assert.ok(Object.values(lucky.statuses).includes("not-found"));
});

test("a rare hit is deterministic; a missing example has separate limit and exhaustion states", () => {
  const opts = { target: 8, directions: ["hit"] };
  const rare = run(opts);
  assert.deepEqual(rare.counts, { hit: 2, miss: 510 });
  assert.deepEqual(rare.requirements.hit.map(({ round, winner }) => [round, seeds[winner]]), [
    [4, "1win"], [4, "NAVI"], [4, "FlyQuest"], [4, "Liquid"], [4, "PARIVISION"],
  ]);
  assert.deepEqual(rare.statuses, { hit: "found", miss: "not-requested" });
  assert.deepEqual(rare, run(opts));
  replay(rare.examples.hit, afterR3, "deciders-bo3");
  assert.equal(final({ target: 7 }).proofs.hit, undefined, "a hit needs all three matches");

  const limited = run({ ...opts, limit: 1 });
  assert.equal(limited.statuses.hit, "not-found");
  assert.equal(limited.stopReason, "limit");
  const exhausted = final({ target: 8, directions: ["hit"] });
  assert.equal(exhausted.statuses.hit, "ruled-out");
  assert.equal(exhausted.exhaustive, true);
  assert.equal(exhausted.guaranteed, "miss");
  assert.deepEqual(exhausted.proofs, {}, "no arbitrary fixture gets credit for a settled result");
});

test("the default search exhausts at 12 remaining games but caps at 13", () => {
  const at = (recorded) => run({ fixed: new Map([...r1, ...r2, ...r3.slice(0, recorded)]) });
  const twelve = at(5), thirteen = at(4);
  assert.equal(twelve.visited, 4096);
  assert.equal(twelve.exhaustive, true);
  assert.equal(thirteen.visited, 2048);
  assert.equal(thirteen.exhaustive, false);
});

test("early default cap, single-direction witness stop, and immutable input snapshot", () => {
  const fixed = new Map([...r1, ...r2]);
  const early = run({ fixed });
  assert.equal(early.visited, 2048);
  assert.equal(early.exhaustive, false);
  assert.equal(early.stopReason, "limit");
  const direction = Object.keys(early.examples)[0];
  assert.ok(direction);
  const one = run({ fixed, directions: [direction] });
  assert.equal(one.stopReason, "witness");
  assert.ok(one.visited < early.visited);
  assert.deepEqual(one.examples[direction], early.examples[direction]);

  const live = new Map([...afterR3, r4[1]]), liveCopy = new Map(live);
  const picks = slots.map((group) => group.slice()), directions = ["miss"];
  const search = createSwissHypothesis({ n, fixed: live, slots: picks, target: 5, directions });
  live.clear();
  picks[0].reverse();
  directions[0] = "hit";
  while (!search.step()) { /* drain */ }
  assert.deepEqual(search.result, run({ fixed: liveCopy, directions: ["miss"] }));
  replay(search.result.examples.miss, liveCopy, "deciders-bo3");
});

test("browser scripts register the same API on MajorSim", () => {
  const globals = { self: {} };
  for (const script of ["../js/engine.js", "../js/picks.js", "../js/hypothesis.js"]) {
    runInNewContext(readFileSync(require.resolve(script), "utf8"), globals);
  }
  const { createSwissHypothesis } = globals.self.MajorSim;
  const search = createSwissHypothesis({ n, fixed: afterR3, slots, target: 5 });
  while (!search.step()) { /* drain */ }
  assert.equal(search.result.visited, 512);
  assert.equal(search.result.counts.miss, 19);
});

test("reject fixed winners or fixtures that do not belong to the settled snapshot", () => {
  assert.throws(() => run({ fixed: new Map([[r1[0][0], team("NAVI")]]) }), /Invalid fixed winner/);
  assert.throws(() => run({ fixed: new Map([r4[0]]) }), /settled fixtures/);
});

test("a watched winner constrains miss examples and can rule out a miss", () => {
  const assume = (winner) => new Map([...afterR3, [navKey, team(winner)]]);
  const withNip = assume("NIP");
  const possible = run({ fixed: withNip, directions: ["miss"] });
  assert.equal(possible.statuses.miss, "found");
  assert.equal(possible.counts.miss, 19);
  assert.equal(replay(possible.examples.miss, withNip, "deciders-bo3").find(({ key }) => key === navKey).winner, team("NIP"));
  assert.equal(run({ fixed: assume("NAVI"), directions: ["miss"] }).statuses.miss, "ruled-out");
  assert.equal(run({ fixed: withNip, directions: ["miss"], limit: 0 }).statuses.miss, "not-found");
  assert.equal(afterR3.has(navKey), false);
});
