"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { unseenCommits, isVisibleCommit } = require("../js/app/news.js");

const base = { id: "base", parents: ["root"] };
const trunk = { id: "trunk", parents: ["base"] };
const feature = { id: "feature", parents: ["root"] };
const merge = { id: "merge", parents: ["trunk", "feature"] };
const root = { id: "root", parents: [] };
const history = { head: merge.id, commits: [merge, feature, trunk, base, root] };

test("a skipped build includes commits newly reachable through a merge", () => {
  const added = unseenCommits(history, { head: base.id, included: [base.id, root.id] });
  assert.deepEqual(added, [merge, feature, trunk]);
  assert.deepEqual(added.filter(isVisibleCommit), [feature, trunk]);
});

test("first use shows just the build commit and reloads and rollbacks stay quiet", () => {
  assert.deepEqual(unseenCommits(history, null), [feature]);
  assert.deepEqual(unseenCommits(history, { head: "unknown", included: ["unknown"] }), [feature]);
  const previous = { head: merge.id, included: history.commits.map(({ id }) => id) };
  assert.deepEqual(unseenCommits(history, previous), []);
  assert.deepEqual(unseenCommits({ head: base.id, commits: [base, root] }, previous), []);
  assert.deepEqual(unseenCommits({ commits: [] }, null), []);
});
