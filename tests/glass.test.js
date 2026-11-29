const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");

const script = readFileSync(`${__dirname}/../js/app/glass.js`, "utf8");

test("a timeline resize does not cancel a pill slide when its destination is unchanged", () => {
  let barTop = 100, tabLeft = 4, tabWidth = 100, onResize, cancelled = 0;
  const barClasses = new Set(), pillClasses = new Set();
  const classList = (classes) => ({
    add: (name) => classes.add(name), contains: (name) => classes.has(name),
    toggle: (name, show) => show ? classes.add(name) : classes.delete(name),
  });
  const tab = { offsetWidth: 100, getBoundingClientRect: () => ({ left: tabLeft, top: barTop + 5, width: tabWidth, height: 34 }) };
  const bar = {
    clientLeft: 1, clientTop: 1, classList: classList(barClasses), querySelector: () => tab,
    getBoundingClientRect: () => ({ left: 0, top: barTop }),
  };
  const canvas = { getContext: () => null };
  const pill = {
    style: {}, classList: classList(pillClasses), querySelector: () => canvas,
    getAnimations: () => [{ cancel: () => cancelled++ }],
  };
  const App = { reducedMotion: () => false };
  const ResizeObserver = class { constructor(fn) { onResize = fn; } observe() {} };
  const categoryClasses = new Set(), categoryPillClasses = new Set();
  let categoryLeft = 5, reduced = false;
  App.reducedMotion = () => reduced;
  const category = { ...tab, getBoundingClientRect: () => ({ left: categoryLeft, top: 5, width: 65, height: 44 }) };
  const categoryBar = { ...bar, classList: classList(categoryClasses), getBoundingClientRect: () => ({ left: 0, top: 0 }),
    querySelector: (selector) => selector === '[aria-pressed="true"]' ? category : null };
  const categoryPill = { ...pill, style: {}, classList: classList(categoryPillClasses), getAnimations: () => [] };
  const elements = { pageTabs: bar, pageTabPill: pill, glassBackdrop: canvas,
    pickConsensusCategories: categoryBar, consensusTabPill: categoryPill };
  runInNewContext(script, {
    window: { App, ResizeObserver }, ResizeObserver, performance, CSS: { supports: () => false },
    document: { getElementById: (id) => elements[id], querySelectorAll: () => [] },
    getComputedStyle: () => ({ backgroundImage: "none", transitionDuration: "0.42s" }), cancelAnimationFrame() {},
  });
  App.bindTabGlass();
  cancelled = 0;
  tabLeft = 122;
  App.positionTabGlass(true);
  barTop += 46;
  onResize();
  assert.ok(pillClasses.has("pill-slide"));
  assert.equal(cancelled, 0);
  assert.equal(pill.style.left, "121px");
  tabWidth += 18;
  onResize();
  assert.equal(pill.style.width, "118px");
  assert.ok(!pillClasses.has("pill-slide"));
  assert.equal(cancelled, 1);

  categoryLeft = 92;
  App.positionConsensusGlass(true);
  assert.equal(categoryPill.style.left, "91px");
  assert.equal(pill.style.left, "121px");
  assert.ok(categoryPillClasses.has("pill-slide"));
  reduced = true;
  categoryLeft = 5;
  App.positionConsensusGlass(true);
  assert.equal(categoryPill.style.left, "4px");
  assert.ok(!categoryPillClasses.has("pill-slide"));
});
