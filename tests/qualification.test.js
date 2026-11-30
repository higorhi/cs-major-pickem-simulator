"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { runInNewContext } = require("node:vm");
const { readFileSync } = require("node:fs");
const { resolveEvent, stageView, validateEvent } = require("../js/events.js");
const { matchKey, runPartialScenario, runScenario } = require("../js/engine.js");
const { runPartialBracketScenario } = require("../js/playoffs.js");
const { planMatchResults } = require("../js/storage.js");

const context = { self: {} };
runInNewContext(readFileSync(require.resolve("../events/singapore-2026.js"), "utf8"), context);
const singapore = structuredClone(context.self.MajorEvents[0]);
const [stage1, stage2] = singapore.stages;
const expected = ["flyquest", "nip", "liquid", "eternal-fire", "parivision", "imperial", "lynn-vision", "100-thieves"];
const invites = stage2.seeds.slice(0, 8);
const target = { id: "next", type: "swiss", series: "all-bo3", qualification: { from: stage1.id, invites }, seeds: null };
const finals = { id: "finals", type: "playoffs", rounds: [3, 3, 5], qualification: { from: stage1.id } };
const withStages = (...stages) => ({ ...singapore, stages });
const run = (source = stage1, saved = []) => resolveEvent(withStages(source, target, finals), (id) => id === source.id ? saved : []);
const flip = (r) => ({ ...r, winner: r.a === r.winner ? r.b : r.a });
const reverse = (r) => ({ ...r, a: r.b, b: r.a });

function resultKey(view, r) {
  return matchKey(r.round, view.keys.indexOf(r.a), view.keys.indexOf(r.b));
}

test("mixed rounds settle together and a valid shipped winner replaces only its conflicting saved result", () => {
  const shipped = stage1.results.filter((r) => r.round % 2 === 1);
  const saved = stage1.results.filter((r) => r.round % 2 === 0);
  const conflict = reverse(flip(shipped[0]));
  const officialEcho = reverse(shipped[1]);
  const resolved = run({ ...stage1, results: shipped }, [...saved, conflict, officialEcho]);
  const source = resolved.get(stage1.id);
  assert.equal(source.results.size, 33);
  assert.equal(source.shippedResults.size, shipped.length);
  assert.equal(source.shippedResults.get(resultKey(source, conflict)), source.keys.indexOf(shipped[0].winner));
  assert.deepEqual(source.replaced, [resultKey(source, conflict)]);
  assert.deepEqual(source.inactiveResults, []);
  assert.deepEqual(source.warnings, []);
  const next = resolved.get(target.id);
  assert.deepEqual(next.keys, [...invites, ...expected]);
  assert.deepEqual(next.qualification, { from: stage1.id, settled: true });
  assert.equal(next.ratingReady, false);
  assert.equal(next.results.size, 0);
  assert.equal(resolved.get(finals.id).results.size, 0);
});

test("results import settles all stages at once and keeps official results authoritative", () => {
  const [official, correction, untouched, ...rest] = stage1.results;
  const event = withStages({ ...stage1, results: [official] }, target, finals);
  const next = { round: 1, a: invites[0], b: expected[0], winner: expected[0] };
  const held = { ...next, b: "not-in-this-build", winner: invites[0] };
  const saved = { [stage1.id]: [flip(correction), null, untouched, ...rest] };
  const incoming = { [stage1.id]: [reverse(flip(official)), reverse(correction)], [target.id]: [next, held] };
  const plan = planMatchResults(event, (id) => saved[id], incoming, resolveEvent);
  assert.deepEqual(plan.report, [
    { id: stage1.id, added: 0, replaced: 1, official: 1, inactive: 0, unchanged: 0 },
    { id: target.id, added: 2, replaced: 0, official: 0, inactive: 1, unchanged: 0 },
  ]);
  assert.deepEqual(saved[stage1.id][0], flip(correction), "preview did not modify saved rows");
  const rows = (id) => plan.updates.get(id) || saved[id];
  assert.deepEqual(rows(stage1.id), [reverse(correction), untouched, ...rest]);
  const settled = resolveEvent(event, rows);
  assert.deepEqual(settled.get(stage1.id).qualifiers, expected);
  assert.equal(settled.get(target.id).results.size, 1);
  assert.deepEqual(settled.get(target.id).inactiveResults, [held]);
  assert.equal(planMatchResults(event, rows, incoming, resolveEvent).updates.size, 0);
});

test("results imports report unlisted downstream fixtures that become inactive without deleting them", () => {
  const event = withStages({ ...stage1, results: [] }, target);
  const first = stage1.results[0];
  const next = { round: 1, a: invites[0], b: expected[0], winner: expected[0] };
  const saved = { [stage1.id]: stage1.results, [target.id]: [next] };
  const plan = planMatchResults(event, (id) => saved[id], { [stage1.id]: [flip(first)] }, resolveEvent);
  assert.equal(plan.report.find(({ id }) => id === target.id).inactive, 1);
  assert.equal(plan.updates.has(target.id), false);
  const view = resolveEvent(event, (id) => plan.updates.get(id) || saved[id]).get(target.id);
  assert.equal(view.results.size, 0);
  assert.deepEqual(view.inactiveResults, [next]);
});

test("32 real fixtures are incomplete even with a hypothetical winner, a duplicate, or an invalid replacement", () => {
  const [last, ...rest] = stage1.results.slice().reverse();
  const invalidWinner = { ...last, winner: stage1.seeds.find((k) => k !== last.a && k !== last.b) };
  const impossible = { ...last, a: stage1.seeds[0], b: stage1.seeds[1], winner: stage1.seeds[0] };
  for (const extra of [reverse(rest[0]), invalidWinner, impossible, { ...last, round: 6 }]) {
    const resolved = run({ ...stage1, results: [...rest, extra], forced: [last] });
    const source = resolved.get(stage1.id);
    assert.equal(source.results.size, 32);
    assert.equal(source.warnings.length, 1);
    assert.equal(source.qualifiers, null);
    assert.equal(resolved.get(target.id).teams, null);
    assert.deepEqual(resolved.get(target.id).qualification, { from: stage1.id, settled: false, reason: "source-incomplete" });
  }
});

test("malformed bundled winners do not shadow valid saved winners and duplicate saved entries do not override", () => {
  const first = stage1.results[0];
  const source = run({ ...stage1, results: [{ ...first, winner: "not-playing" }, ...stage1.results.slice(1)] }, [first, flip(first)]).get(stage1.id);
  assert.equal(source.results.size, 33);
  assert.equal(source.shippedResults.size, 32);
  assert.equal(source.results.get(resultKey(source, first)), source.keys.indexOf(first.winner));
  assert.equal(source.warnings.length, 2);
  assert.deepEqual(source.replaced, []);
  assert.deepEqual(source.inactiveResults, []);
});

test("only known Swiss rounds and real playoff feeder paths are accepted", () => {
  const afterFirst = stage1.results.find((r) => r.round === 2);
  const blocked = run({ ...stage1, results: [stage1.results[0]] }, [afterFirst]).get(stage1.id);
  assert.equal(blocked.results.size, 1);
  assert.deepEqual(blocked.inactiveResults, [afterFirst]);

  const [a, b, c, d, e, f, g, h] = expected;
  const qf1 = { round: 1, a, b: h, winner: a };
  const qf2 = { round: 1, a: d, b: e, winner: d };
  const semi = { round: 2, a, b: d, winner: a };
  const wrongHalf = { round: 2, a, b, winner: a };
  const event = withStages(stage1, { ...finals, results: [semi] });
  const opts = (entries) => (id) => id === finals.id ? entries : [];
  let view = resolveEvent(event, opts([qf1, wrongHalf])).get(finals.id);
  assert.equal(view.results.size, 1);
  assert.equal(view.shippedResults.size, 0);
  assert.deepEqual(view.inactiveResults, [wrongHalf]);
  view = resolveEvent(event, opts([qf1, qf2, wrongHalf])).get(finals.id);
  assert.equal(view.results.size, 3, "a semifinal can settle without the other half's quarterfinals");
  assert.equal(view.shippedResults.get(resultKey(view, semi)), 0);
  assert.deepEqual(view.inactiveResults, [wrongHalf]);
});

test("directory metadata does not participate in field resolution, fixtures or qualification", () => {
  const event = withStages(stage1, target, finals);
  const without = { ...event, majorRankings: undefined, majorRoster: undefined };
  assert.deepEqual(resolveEvent(event), resolveEvent(without));
  const view = resolveEvent(event).get(target.id);
  assert.equal(view.ratingReady, false);
  const { rows } = require("../js/events.js").majorTeamDirectory(event, view.keys);
  assert.ok(rows.every(({ roster, vrs }) => roster?.players.length === 5 && vrs.rank != null));
});

test("Singapore Stage 1 reproduces Stage 2 seeds 9–16 by record, final Buchholz and initial seed", () => {
  const source = resolveEvent(singapore).get(stage1.id);
  assert.equal(source.shippedResults.size, 33);
  assert.deepEqual(source.qualifiers, expected);
  assert.deepEqual(source.qualifiers, stage2.seeds.slice(8));

  const flat = source.keys.map(() => source.keys.map(() => 0.5));
  const { trace, wins, losses } = runPartialScenario(flat, { fixed: source.results });
  const seed = (key) => source.keys.indexOf(key);
  const buchholz = (key, through, includeEliminated = true) => {
    const i = seed(key);
    const matches = trace.filter((t) => t.a === i || t.b === i);
    const opponents = matches.map((t) => t.a === i ? t.b : t.a).filter((o) => includeEliminated || wins[o] === 3);
    return opponents.reduce((total, o) => total + trace.filter((t) => t.round <= through && (t.a === o || t.b === o))
      .reduce((diff, t) => diff + (t.winner === o ? 1 : -1), 0), 0);
  };
  assert.ok(buchholz("imperial", 5) > buchholz("nip", 5));
  assert.ok(losses[seed("nip")] < losses[seed("imperial")]);
  assert.equal(buchholz("flyquest", 3), buchholz("nip", 3));
  assert.ok(seed("nip") < seed("flyquest"));
  assert.ok(buchholz("flyquest", 5) > buchholz("nip", 5), "late opponent matches favor FlyQuest");
  assert.equal(buchholz("liquid", 5), buchholz("eternal-fire", 5));
  assert.ok(seed("liquid") < seed("eternal-fire"));
  assert.equal(buchholz("parivision", 5, false), buchholz("liquid", 5, false));
  assert.ok(seed("parivision") < seed("liquid"));
  assert.ok(buchholz("liquid", 5) > buchholz("parivision", 5), "eliminated opponents change the order");
});

test("qualification declarations require an earlier Swiss source and the correct unique invite keys", () => {
  for (const from of ["unknown", target.id, finals.id]) {
    assert.throws(() => validateEvent(withStages(stage1, { ...target, qualification: { from, invites } }, finals)), /earlier Swiss stage/);
  }
  assert.throws(() => validateEvent(withStages(stage1, finals, { ...target, qualification: { from: finals.id, invites } })), /earlier Swiss stage/);
  for (const [badInvites, message] of [[[], /list 8 qualification invites/], [[...invites.slice(1), "unknown"], /unknown team/],
    [[...invites.slice(1), invites[1]], /twice/]]) {
    assert.throws(() => validateEvent(withStages(stage1, { ...target, qualification: { from: stage1.id, invites: badInvites } })), message);
  }
  assert.throws(() => validateEvent(withStages(stage1, { ...finals, qualification: { from: stage1.id, invites } })), /list 0 qualification invites/);
});

test("an invite collision locks derivation; explicit fields remain authoritative and unconfigured stages stay unset", () => {
  const collision = { ...target, qualification: { from: stage1.id, invites: [...invites.slice(1), expected[0]] } };
  const unresolved = resolveEvent(withStages(stage1, collision)).get(target.id);
  assert.equal(unresolved.teams, null);
  assert.deepEqual(unresolved.qualification, { from: stage1.id, settled: false, reason: "invite-collision" });
  const official = { ...target, seeds: stage2.seeds.slice().reverse() };
  for (const source of [stage1, { ...stage1, results: [] }]) {
    const event = withStages(source, official, { ...finals, qualification: undefined });
    const resolved = resolveEvent(event);
    assert.deepEqual(resolved.get(official.id).keys, official.seeds);
    assert.deepEqual(resolved.get(official.id).teams, stageView(event, official.id).teams);
    assert.equal(resolved.get(official.id).qualification.settled, true);
    assert.equal(resolved.get(finals.id).keys, null);
    assert.equal(resolved.get(finals.id).qualification, null);
  }
  assert.throws(() => resolveEvent(withStages(stage1, { ...target, seeds: [expected[0]] })), /list 16 teams/);
  assert.equal(stageView(withStages(stage1, target), target.id).keys, null, "legacy views do not derive fields");
});

test("Singapore's declared Stage 2 to Stage 3 to playoffs handoffs resolve without ratings or written winners", () => {
  const [,, stage3, playoffs] = singapore.stages;
  assert.equal(stage3.seeds, null);
  assert.equal(playoffs.seeds, null);
  const matrix = (n) => Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => a < b ? 0.6 : 0.4));
  // Generate deterministic fixture data for this test, then pass it as recorded results.
  const fixture = (stage) => runScenario(matrix(16), { mode: "chalk", series: stage.series }).trace.map(({ round, a, b, winner }) =>
    ({ round, a: stage.keys[a], b: stage.keys[b], winner: stage.keys[winner] }));
  const stage2Results = fixture(stageView(singapore, stage2.id));
  const saved = { [stage2.id]: stage2Results.slice(0, -1) };
  const resolve = () => resolveEvent(singapore, (id) => saved[id]);
  assert.equal(resolve().get(stage3.id).keys, null);
  saved[stage2.id] = stage2Results;
  const swiss = resolve().get(stage3.id);
  const expectedInvites = ["mouz", "vitality", "furia", "aurora", "spirit", "betboom", "falcons", "legacy"];
  assert.deepEqual(swiss.keys, [...expectedInvites, "fut", "nemiga", "g2", "1win", "navi", "astralis", "the-mongolz", "mibr"]);
  assert.equal(swiss.ratingReady, false);
  assert.equal(swiss.results.size, 0);
  const opening = runPartialScenario(matrix(16), { series: swiss.series }).trace;
  assert.equal(opening.length, 8);
  assert.ok(opening.every(({ bo, winner }) => bo === 3 && winner === null));
  assert.equal(resolve().get(playoffs.id).keys, null);
  saved[stage3.id] = fixture(swiss);
  const bracket = resolve().get(playoffs.id);
  assert.deepEqual(bracket.keys, expectedInvites);
  assert.equal(bracket.ratingReady, false);
  assert.equal(bracket.results.size, 0);
  const matches = runPartialBracketScenario(matrix(8), { rounds: bracket.rounds }).trace;
  assert.deepEqual(matches.map(({ bo }) => bo), [3, 3, 3, 3, 3, 3, 5]);
  assert.deepEqual(matches.slice(0, 4).map(({ a, b }) => [bracket.keys[a], bracket.keys[b]]), [
    ["mouz", "legacy"], ["aurora", "spirit"], ["vitality", "falcons"], ["furia", "betboom"],
  ]);
  assert.ok(matches.every(({ winner }) => winner === null));
});

test("qualifying without ratings works, and field-keyed pre-start snapshots enable odds without reseeding", () => {
  const source = { ...stage1, ratings: undefined };
  const destination = { ...target, startDate: stage2.startDate, ratings: stage2.ratings };
  const resolved = resolveEvent(withStages(source, destination));
  assert.equal(resolved.get(source.id).ratingReady, false);
  assert.equal(resolved.get(destination.id).ratingReady, true);
  assert.deepEqual(resolved.get(destination.id).keys, [...invites, ...expected]);
  assert.equal(resolved.get(destination.id).teams[0].vrs, stage2.ratings.values[invites[0]].vrs);
  assert.equal(resolved.get(destination.id).results.size, 0);
});

test("relocking leaves raw downstream entries inactive and allows restoration without mutating saves", () => {
  const result = Object.freeze({ round: 1, a: expected[0], b: expected[7], winner: expected[0] });
  const saved = Object.freeze([result]);
  const resolve = (source) => resolveEvent(withStages(source, finals), (id) => id === finals.id ? saved : []).get(finals.id);
  assert.equal(resolve(stage1).results.size, 1);
  const blocked = resolve({ ...stage1, results: stage1.results.slice(0, -1) });
  assert.equal(blocked.results.size, 0);
  assert.equal(blocked.inactiveResults[0], result);
  assert.equal(resolve(stage1).results.size, 1);
});
