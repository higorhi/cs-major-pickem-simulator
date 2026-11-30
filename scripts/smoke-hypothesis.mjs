// Opt-in: node scripts/smoke-hypothesis.mjs "C:/Program Files/Google/Chrome/Application/chrome.exe"
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const windows = process.platform === 'win32';
const executable = process.argv[2] ?? (windows ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const chrome = windows ? executable.replace(/^\/([a-z])\//i, '$1:/') : executable;
const app = new URL('../dist/pickem-simulator.html', import.meta.url);
const profile = await mkdtemp(join(tmpdir(), 'pickem-hypothesis-'));
const browser = spawn(chrome, ['--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-background-networking', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
let spawnError, socket, phase = 'launch Chrome';
let id = 0;
const pending = new Map(), errors = [];
const exited = new Promise((resolve) => {
  browser.once('error', (error) => { spawnError = error; resolve(); });
  browser.once('exit', resolve);
});

async function until(check, label, ms = 12_000) {
  const deadline = Date.now() + ms;
  do {
    const result = await check();
    if (result) return result;
    await sleep(40);
  } while (Date.now() < deadline);
  throw new Error(`Timed out: ${label}`);
}

function cdp(method, params = {}, timeout = 12_000) {
  return new Promise((resolve, reject) => {
    const key = ++id;
    const timer = setTimeout(() => { pending.delete(key); reject(new Error(`CDP timed out: ${method}`)); }, timeout);
    pending.set(key, (message) => {
      clearTimeout(timer);
      if (message.error) reject(new Error(`${method}: ${message.error.message}`));
      else resolve(message.result);
    });
    socket.send(JSON.stringify({ id: key, method, params }));
  });
}

async function evaluate(fn, ...args) {
  const { result, exceptionDetails } = await cdp('Runtime.evaluate', {
    expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

// Runs in the shipped file:// page, not against imported source modules.
function setup() {
  const { state, S } = App;
  const q = (selector) => document.querySelector(selector);
  const all = (selector) => [...document.querySelectorAll(selector)];
  const check = (value, message) => { if (!value) throw new Error(message); };
  const equal = (actual, expected, message) => check(JSON.stringify(actual) === JSON.stringify(expected),
    `${message}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  const visible = (selector) => !!q(selector)?.getClientRects().length;
  const text = (selector) => q(selector)?.textContent.trim();
  const click = (selector) => { check(visible(selector) && !q(selector).disabled, `Cannot click ${selector}`); q(selector).click(); };
  const select = (selector, value) => { check(visible(selector), `Cannot select ${selector}`);
    q(selector).value = value; q(selector).dispatchEvent(new Event('change', { bubbles: true })); };
  const focus = (selector) => check(document.activeElement === q(selector), `Expected focus on ${selector}; got ${document.activeElement?.outerHTML.slice(0, 160)}`);
  const wait = async (test, label) => {
    const end = performance.now() + 6500;
    do { if (test()) return; await new Promise((resolve) => setTimeout(resolve, 25)); } while (performance.now() < end);
    throw new Error(`Timed out in app: ${label}; page=${App.currentPage()}, searches=${jobs.length}, ticket=${text('#ticketHypothesis-0 [role=status]')}, focus=${document.activeElement?.outerHTML.slice(0, 200)}`);
  };
  clearTimeout(state.many.timer);
  state.many.count = 1000;
  App.loadStage('singapore-2026', 'stage-2');
  clearTimeout(state.many.timer);
  App.setLanguage('en');
  // Same frozen seeds/results/card as tests/hypothesis.test.js, independent of shipped scores.
  equal(state.teams.map((team) => team.name), ['FUT', 'Nemiga', 'G2', '1win', 'NAVI', 'Astralis', 'The MongolZ', 'MIBR',
    'FlyQuest', 'NIP', 'Liquid', 'Eternal Fire', 'PARIVISION', 'Imperial', 'Lynn Vision', '100 Thieves'], 'Singapore seed order');
  const rounds = [
    [[0, 8], [9, 1], [2, 10], [3, 11], [4, 12], [5, 13], [6, 14], [15, 7]],
    [[0, 15], [2, 9], [3, 6], [5, 4], [1, 14], [7, 13], [8, 12], [10, 11]],
    [[0, 5], [2, 3], [9, 7], [1, 15], [4, 10], [6, 8], [11, 14], [12, 13]],
  ];
  const r3 = rounds.flatMap((pairs, i) => pairs.map(([a, b]) => [S.matchKey(i + 1, a, b), a]));
  const navi = S.matchKey(4, 4, 9);
  const slots = [[0, 6], [3, 2, 10, 4, 1, 12], [13, 14]];
  const card = { name: 'Frozen Singapore', slots: slots.map((slot) => [...slot]) };
  state.cards = [card];
  state.results = new Map(r3);
  state.editing[state.stage.id] = false;
  state.target = 5;
  equal(App.completeRounds(), 3, 'frozen completed rounds');
  state.single.forced = new Map([[navi, 4]]);
  state.single.projected = true;
  state.single.undoPins = new Map([[navi, 9]]);
  check(App.saveBracketDraft(), 'save a real draft pin');
  const draft = () => App.store.readBracketDraftKeys(state.event.id, state.stage.id);
  equal(draft().length, 1, 'one persisted draft pin');
  App.save();

  // Controlled tally inputs only. Headline, threshold, and comparison still use the real renderer/scorer.
  function sweep(hits) {
    const count = 10_000, codes = new Uint8Array(16 * count).fill(3);
    for (let i = 0; i < hits; i++) slots.forEach((group, slot) => group.forEach((team) => { codes[i * 16 + team] = [0, 1, 5][slot]; }));
    const run = { codes, count, counts: S.tally(codes, 16, count) };
    return { pooled: run, runs: App.SWEEP.map(() => run), cache: new Map() };
  }
  const baselineRun = sweep(5000);
  let destinationRun;
  App.trackingContext = () => ({ ...S.trackingEndpoints({ range: App.timelineRange(), point: App.viewingPoint(),
    completed: App.completeRounds(), replay: state.replay, results: state.results }), baselineRun, destinationRun,
    identity: JSON.stringify([state.replay, [...state.results], App.timelineRange()]) });
  const odds = (hits) => { destinationRun = hits == null ? null : sweep(hits); App.renderPickem(); };

  const jobs = [], engine = S.createSwissHypothesis;
  let pause = false, limit;
  S.createSwissHypothesis = (options) => {
    const job = { fixed: [...options.fixed], directions: options.directions, steps: 0 };
    jobs.push(job);
    const search = engine({ ...options, limit });
    return { get result() { return search.result; }, step() { job.steps++; return job.done = !pause && search.step(); } };
  };
  const trigger = '#cards .hypothesis-trigger', ticket = '#ticketHypothesis-0';
  const show = `${ticket} [data-hypothesis-show]`, close = `${ticket} [data-hypothesis-close]`;
  const board = '#bracket', back = '#bracketHypothesis-back', summary = '#bracketHypothesis-ticket';
  const example = (direction) => `#bracketHypothesis-example-${direction}`;
  const page = (name) => click(`.tab-btn[data-tab="${name}"]`);
  const preview = (fixed) => {
    check(q('#tab-bracket').classList.contains('is-hypothesis-preview'), 'normal bracket is in preview mode');
    equal(all(`${board} .winner-real`).length, fixed, 'recorded winners');
    equal(all(`${board} .winner-pin`).length, 33 - fixed, 'hypothetical winners use the normal pin tiles');
    equal(all(`${board} .match button[aria-disabled="true"]`).length, 66, 'read-only team tiles');
    check(all(`${board} .match .team .logo`).length === 66, 'normal team tiles');
  };
  const invariants = () => JSON.stringify({ results: [...state.results], cards: state.cards, target: state.target, replay: state.replay,
    range: App.timelineRange(), draft: draft(), forced: [...state.single.forced], undo: [...(state.single.undoPins ?? [])],
    projections: state.single.projected });
  Object.assign(window, { smoke: { q, all, check, equal, visible, text, click, select, focus, wait, r3, navi, odds, jobs,
    pause: (value) => { pause = value; }, limit: (value) => { limit = value; }, trigger, ticket, show, close, board, back, summary, example, page, preview, invariants } });
  App.renderTimeline(); App.renderScenario(); page('picks'); odds(9900);
}

try {
  const port = await until(async () => {
    if (spawnError) throw spawnError;
    if (browser.exitCode != null) throw new Error(`Chrome exited with code ${browser.exitCode}`);
    try { return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0]; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }, 'Chrome debugging port');
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(5000) })).json();
  socket = new WebSocket(pages.find((page) => page.type === 'page').webSocketDebuggerUrl);
  await until(() => socket.readyState === WebSocket.OPEN, 'CDP WebSocket');
  socket.addEventListener('message', ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.description ?? a.value).join(' '));
  });
  await cdp('Runtime.enable');
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  phase = 'load dist and freeze Singapore R3';
  const navigation = await cdp('Page.navigate', { url: app.href });
  assert.equal(navigation.errorText, undefined);
  await until(() => evaluate(() => !!window.App?.state.stage && document.readyState === 'complete'), 'app boot');
  await evaluate(setup);

  phase = 'tracking sparkline draws in without replaying on unchanged data';
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await evaluate(() => {
    const { q, check } = smoke;
    const cachedRun = App.cachedRun, forecast = App.swissForecast;
    const tracking = App.trackingContext();
    const chart = () => q('#cards .trend .spark');
    const draws = () => chart().getAnimations({ subtree: true }).filter(({ animationName }) => animationName === 'spark-draw');
    try {
      App.cachedRun = () => null;
      App.renderTrend(tracking);
      check(draws().length === 0, 'pending values do not draw invented segments');
      const dot = chart().querySelector('circle.pending');
      const bob = dot.getAnimations().find(({ animationName }) => animationName === 'spark-bob');
      check(!!bob, 'a pending dot bobs');
      const visualY = (point = dot) => {
        const { transform } = getComputedStyle(point);
        return +point.getAttribute('cy') + (transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42);
      };
      bob.pause();
      bob.currentTime = 337.5;
      const beforeLanding = visualY();
      check(beforeLanding < +dot.getAttribute('cy') - 3, 'the bob visibly lifts the dot');
      App.cachedRun = (fixed) => ({ trendFixture: .45 + .02 * fixed.size });
      App.swissForecast = (card, run) => run?.trendFixture != null ? { pAtLeast: run.trendFixture } : forecast(card, run);
      App.renderTrend(tracking);
      const started = draws();
      check(started.length > 0 && q('#cards .spark polyline').getAttribute('pathLength') === '1', 'newly available segments draw in');
      const landing = dot.getAnimations().find(({ effect }) => effect.getTiming().duration === 280);
      check(!!landing && !dot.classList.contains('pending'), 'the resolved dot glides to its forecast');
      landing.pause();
      landing.currentTime = 0;
      check(Math.abs(visualY() - beforeLanding) < .25, 'the glide starts at the dot’s current position');
      App.renderTrend(tracking);
      check(dot.getAnimations().includes(landing), 'an unchanged render preserves the glide');
      check(draws().every((animation) => started.includes(animation)), 'repainting does not restart the draw');
      landing.finish();
      check(Math.abs(visualY() - +dot.getAttribute('cy')) < .25, 'the dot lands at its exact forecast position');
      const endpoints = [dot, [...chart().querySelectorAll('circle:not([hidden])')].at(-1)];
      endpoints.forEach((point) => point.getAnimations().filter(({ effect }) => effect.getTiming().duration === 280).forEach((animation) => animation.finish()));
      const oldY = endpoints.map((point) => visualY(point));
      App.cachedRun = (fixed) => ({ trendFixture: .95 - .02 * fixed.size });
      App.renderTrend(tracking);
      endpoints.forEach((point, i) => {
        const glide = point.getAnimations().find(({ effect }) => effect.getTiming().duration === 280);
        check(!!glide, 'already-known endpoints glide when the chart changes');
        glide.pause();
        glide.currentTime = 0;
        check(Math.abs(visualY(point) - oldY[i]) < .25, 'the endpoint does not snap to its new position');
        glide.finish();
        check(Math.abs(visualY(point) - +point.getAttribute('cy')) < .25, 'the endpoint settles at its updated forecast');
      });
    } finally {
      App.cachedRun = cachedRun;
      App.swissForecast = forecast;
      App.renderTrend(tracking);
    }
  });
  phase = 'shared probability history reveals new lines and dots once in view';
  await evaluate(async () => {
    const { q, check, wait } = smoke;
    const box = q('#probabilityHistory');
    const data = { points: [0, 1, 2].map((round) => ({ key: String(round), round, label: `Point ${round}` })), viewing: '2',
      series: new Map([[0, { name: 'Card A', color: 'blue', values: [.2, .5, .8] }],
        [1, { name: 'Card B', color: 'orange', values: [.3, .4, .5] }]]) };
    App.renderProbabilityHistory(null);
    window.scrollTo({ top: 0, behavior: 'instant' });
    box.style.marginBlockStart = '120vh';
    try {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      App.renderProbabilityHistory(data);
      const line = box.querySelector('.history-series line'), dot = box.querySelector('.history-series circle');
      check(getComputedStyle(line).opacity === '0' && getComputedStyle(dot).opacity === '0' && line.getAnimations().length === 0,
        'first reveal waits while the plot is below the fold');
      q('#probabilityHistory .history-plane').scrollIntoView({ block: 'center', behavior: 'instant' });
      const lineDraw = () => line.getAnimations().find(({ id }) => id === 'history-draw');
      await wait(() => !!lineDraw() && dot.getAnimations().some(({ id }) => id === 'history-point-in'), 'visible chart draws its line and brings in the dots');
      const draw = lineDraw();
      draw.pause();
      draw.currentTime = 190;
      const offset = parseFloat(getComputedStyle(line).strokeDashoffset);
      check(offset > 0 && offset < 1 && line.getAttribute('pathLength') === '1', 'segment is only partly drawn during the reveal');
      App.renderProbabilityHistory(data);
      check(lineDraw() === draw, 'unchanged data does not restart the reveal');
      draw.finish();
    } finally {
      box.style.removeProperty('margin-block-start');
      window.scrollTo({ top: 0, behavior: 'instant' });
      App.renderProbabilityHistory(null);
      App.renderTrend(App.trackingContext());
    }
  });
  phase = 'shared probability history keeps its endpoints attached while they glide';
  await evaluate(() => {
    const { check, q } = smoke;
    const points = [0, 1, 2].map((round) => ({ key: String(round), round, label: `Point ${round}` }));
    const data = (values) => ({ points, viewing: '2', series: new Map([
      [0, { name: 'Card A', color: 'blue', values }], [1, { name: 'Card B', color: 'orange', values: [.3, .4, .5] }],
    ]) });
    const saved = window.requestAnimationFrame;
    const frames = [];
    App.renderProbabilityHistory(null);
    window.requestAnimationFrame = (fn) => frames.push(fn);
    try {
      App.renderProbabilityHistory(data([.2, .5, .8]));
      const series = q('.history-lines [data-series="0"]');
      const ends = [series.querySelector('[data-point="0"]'), series.querySelector('[data-point="2"]')];
      const y = (node, attr = 'cy') => parseFloat(node.getAttribute(attr));
      const initial = ends.map((end) => y(end));
      const next = data([.8, .4, .2]);
      App.renderProbabilityHistory(next);
      check(series === q('.history-lines [data-series="0"]') && ends.every((end, i) => y(end) === initial[i]), 'known endpoints start at their previous positions');
      const frame = frames.shift();
      check(!!frame, 'the shared chart schedules a glide');
      const now = performance.now();
      frame(now + 140);
      check(y(ends[0]) < initial[0] && y(ends[0]) > 20 && y(ends[1]) > initial[1] && y(ends[1]) < 80, 'both endpoints are between their old and new positions');
      const lines = series.querySelectorAll('line');
      check(y(lines[0], 'y1') === y(ends[0]) && y(lines[1], 'y2') === y(ends[1]), 'segments follow the moving endpoints');
      App.renderProbabilityHistory(next);
      check(frames.length === 1, 'identical renders do not queue an extra frame');
      frames.shift()(now + 300);
      check(Math.abs(y(ends[0]) - 20) < .1 && Math.abs(y(ends[1]) - 80) < .1, 'both endpoints settle at their exact forecasts');
    } finally {
      window.requestAnimationFrame = saved;
      App.renderTrend(App.trackingContext());
    }
  });
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await evaluate(() => {
    const { q, check } = smoke;
    check(!q('#cards .spark').getAnimations({ subtree: true }).some(({ animationName }) => animationName?.startsWith('spark-')), 'reduced motion skips the sparkline animation');
  });

  phase = 'ticket eligibility, hover and keyboard activation';
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 });
  const cardPoint = await evaluate(async () => {
    const { q, check, equal, visible, text, odds, trigger, jobs, wait } = smoke;
    await wait(() => visible(trigger), 'proof check in background');
    for (const [hits, expected] of [[null, false], [1999, true], [2000, false], [5000, false], [8000, false],
      [8001, true], [9899, true], [120, true], [0, true], [10000, true]]) {
      odds(hits); equal(visible(trigger), expected, `raw odds gate for ${hits}/10000 hits`);
    }
    equal(jobs.length, 1, 'forecast changes do not rerun the proof check');
    odds(9900);
    equal(text('.tracking-value'), '99.0%', 'controlled headline');
    equal(text(trigger), 'How could this miss?', 'rare miss action');
    check(visible('#pickConsensus'), 'consensus visible');
    window.before = smoke.invariants();
    window.consensus = text('#pickConsensus');
    const card = q(trigger).closest('.pcard');
    card.scrollIntoView({ block: 'center', behavior: 'instant' });
    const button = q(trigger), row = button.closest('.tracking-shortcut');
    equal(getComputedStyle(button).opacity, '0', 'shortcut hidden at rest');
    equal(row.getBoundingClientRect().height, 0, 'shortcut takes no row height at rest');
    const forecastPosition = () => {
      const { left, top } = q('.tracking-value').getBoundingClientRect(), bounds = card.getBoundingClientRect();
      return [left - bounds.left, top - bounds.top];
    };
    window.restingForecast = forecastPosition();
    button.hidden = true;
    equal(forecastPosition(), window.restingForecast, 'resting percentage matches a card without the shortcut');
    button.hidden = false;
    const { left, top } = card.getBoundingClientRect();
    return { x: left + 12, y: Math.max(top + 12, 120) };
  });
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...cardPoint });
  await evaluate(async () => {
    const shortcut = smoke.q(smoke.trigger);
    const row = shortcut.closest('.tracking-shortcut');
    smoke.check(getComputedStyle(row).transitionProperty.includes('grid-template-rows'), 'hover animates the row expansion');
    await smoke.wait(() => getComputedStyle(shortcut).opacity === '1', 'hover reveals shortcut');
    const card = shortcut.closest('.pcard').getBoundingClientRect();
    const forecast = smoke.q('.tracking-value').getBoundingClientRect();
    smoke.check(row.getBoundingClientRect().height > 0 && forecast.top - card.top < window.restingForecast[1], 'percentage lifts to make room');
    smoke.check(shortcut.getBoundingClientRect().top > forecast.bottom, 'shortcut opens below the percentage');
  });
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 });
  await evaluate(() => {
    const { q, equal, trigger } = smoke;
    equal(getComputedStyle(q(trigger)).opacity, '0', 'leaving the card hides the shortcut');
    equal(q(trigger).closest('.tracking-shortcut').getBoundingClientRect().height, 0, 'leaving collapses the shortcut row');
    q(trigger).focus();
    equal(getComputedStyle(q(trigger)).opacity, '1', 'keyboard focus reveals the shortcut');
  });
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', text: ' ', windowsVirtualKeyCode: 32 });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });

  phase = 'NAVI proof, ticket/Bracket round trip, and Portuguese';
  await evaluate(async () => {
    const { q, equal, check, text, click, focus, wait, ticket, trigger, jobs, show, close, preview, summary, invariants } = smoke;
    await wait(() => smoke.visible(show), 'miss witness');
    equal(q(trigger).getAttribute('aria-expanded'), 'true', 'expanded disclosure');
    check(q(`${ticket} [role=status]`), 'polite status element');
    focus(trigger);
    equal(smoke.all(`${ticket} .hypothesis-matchup .name`).map((node) => node.textContent), ['NAVI', 'NIP'], 'decisive matchup team tiles');
    equal(text(`${ticket} .hypothesis-round`), 'R4', 'decisive round');
    equal(q(`${ticket} .hypothesis-condition`).getAttribute('aria-label'), 'These results together guarantee this outcome', 'NAVI R4 win guarantees the target');
    check(!/\b(if|and|clinches|busted)\b/i.test(text(`${ticket} .hypothesis-condition`)), 'only matchup text in the condition');
    equal(text(`${ticket} .hypothesis-score b`), 'Example miss · 4 correct (target: 5)', 'miss score');
    equal(smoke.all(`${ticket} .hypothesis-score p`).length, 1, 'one concise example score, no scoring-pick list');
    equal(jobs[0].fixed, smoke.r3, 'search fixed snapshot');
    equal(jobs[0].directions, ['hit', 'miss'], 'background check analyzes both directions');
    check(q(`${ticket} .hypothesis-direction.hit .hypothesis-condition li`), 'hit panel contains the guarantee');
    const alternatives = smoke.all(`${ticket} .hypothesis-alternatives ol > li`);
    equal(alternatives.length, 3, 'other guaranteed clinches');
    check(alternatives.every((group) => group.querySelectorAll('li').length === 2), 'both required matches stay grouped');
    equal(smoke.all(`${ticket} .hypothesis-direction.miss .hypothesis-requirements li`).map((node) => node.textContent),
      ['R4: NIP beats NAVI'], 'only the actual common result is listed');
    check(text(`${ticket} .hypothesis-direction.miss`).includes('Example miss'), 'miss panel contains the example');
    equal(text(show), 'Show example on Bracket', 'English handoff');
    click(show); preview(24); focus('#bracketHypothesisHeading');
    equal(smoke.all('#bracketProof-hit .hypothesis-alternatives ol > li').length, 3, 'same short clinch alternatives on Bracket');
    equal(text('#bracketRequirements-miss li'), 'R4: NIP beats NAVI', 'preview explains the shared prerequisite');
    check(text('#bracket [data-round-column="4"] h3').startsWith('R4'), 'bracket round label');
    check(text('#bracketRequirements-miss').includes('Other matches may still matter'), 'requirement is not presented as sufficient');
    equal(smoke.all('#bracketScore-miss .hypothesis-pin-list ul ul li').length, 9, 'list has one winner for each hypothetical match');
    const beforeTile = invariants();
    q('#bracket .winner-pin').click();
    equal(invariants(), beforeTile, 'read-only example tile cannot change any pin');
    equal(text(summary), 'View ticket summary', 'English return');
    App.setLanguage('pt-BR');
    equal(text(summary), 'Ver resumo da cartela', 'Portuguese return');
    check(text('#bracketScore-miss').includes('4 acertos'), 'Portuguese score');
    click(summary); focus('#ticketHypothesisHeading-0');
    equal(text(show), 'Ver exemplo na chave', 'Portuguese handoff');
    equal(jobs.length, 1, 'language and both handoffs reuse the same search');
    App.setLanguage('en');
    q(close).focus(); click(close); focus(trigger);
    equal(q(trigger).getAttribute('aria-expanded'), 'false', 'collapsed disclosure');
    equal(text('#pickConsensus'), window.consensus, 'consensus unchanged');
    equal(text('.tracking-value'), '99.0%', 'forecast unchanged');
    equal(invariants(), window.before, 'picks/results/target/timeline/draft unchanged');
  });

  phase = 'screenshot export excludes the hypothesis shortcut';
  await evaluate(async () => {
    const { check, equal, click, text, trigger, visible, wait } = smoke;
    let svg;
    const serialize = XMLSerializer.prototype.serializeToString;
    XMLSerializer.prototype.serializeToString = function (node) {
      const markup = serialize.call(this, node);
      if (node.querySelector('foreignObject')) svg = markup;
      return markup;
    };
    try {
      const label = text(trigger);
      click('#copyPicksImage');
      await wait(() => !!svg && !App.$('copyPicksImage').disabled, 'PNG snapshot and export');
      check(svg.includes('Frozen Singapore') && !svg.includes(label), 'export keeps the card without its shortcut');
      check(visible(trigger), 'shortcut restored on the live ticket');
      equal(text(trigger), label, 'live button label unchanged');
    } finally {
      XMLSerializer.prototype.serializeToString = serialize;
    }
  });

  phase = 'Bracket action fade';
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await evaluate(() => {
    const { q, check, page, click } = smoke;
    page('bracket');
    const actions = q('.bracket-card-actions');
    getComputedStyle(actions).display;
    click('#bracketCard [data-focus-card="0"]');
    const fade = () => actions.getAnimations().find(({ transitionProperty }) => transitionProperty === 'opacity');
    check(fade()?.effect.getTiming().duration === 160, 'newly visible what-if actions fade in briefly');
    actions.getAnimations().forEach((animation) => animation.finish());
    click('#bracketCard [data-focus-card="-1"]');
    const closing = fade();
    check(closing?.effect.getTiming().duration === 160, 'hidden what-if actions fade out briefly');
    closing.pause();
    closing.currentTime = 80;
    const opacity = +getComputedStyle(actions).opacity;
    check(opacity > 0 && opacity < 1 && getComputedStyle(q('#bracketExplore')).display !== 'none', 'button remains visible mid-fade');
    actions.getAnimations({ subtree: true }).forEach((animation) => animation.finish());
    check(getComputedStyle(actions).display === 'none', 'finished fade removes the action group');
  });
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

  phase = 'autonomous Bracket at 50% and both examples';
  await evaluate(async () => {
    const { q, all, equal, check, visible, text, page, click, odds, jobs, example, wait, preview, summary, show, trigger } = smoke;
    odds(5000); page('bracket');
    const tabs = q('#pageTabs').getBoundingClientRect(), stage = q('.stagezone').getBoundingClientRect();
    check(Math.abs((tabs.left + tabs.right) - (stage.left + stage.right)) < 2, 'tabs are centered in the main shell');
    const title = q('.bracket-head .titles').getBoundingClientRect(), focusRow = q('#bracketCardFocus').getBoundingClientRect();
    check(focusRow.left >= title.right && Math.abs(focusRow.top - title.top) < 2, 'card focus sits to the right of the title');
    const matchTile = q('#bracket .match button.winner-pin');
    const tileRect = matchTile.getBoundingClientRect();
    const logo = getComputedStyle(matchTile.querySelector('.logo'));
    equal([tileRect.width, tileRect.height], [72, 80], 'compact Swiss match tile');
    equal([logo.width, logo.height], ['34px', '34px'], 'team logo retains its size');
    check(matchTile.querySelector('.scores').getBoundingClientRect().bottom <= tileRect.bottom, 'ratings fit inside the tile');
    const scroll = q('.bracket-scroll');
    check(scroll.scrollWidth <= scroll.clientWidth + 1, 'all Swiss columns fit at the desktop test width');
    equal(getComputedStyle(q('#cards')).getPropertyValue('--tile').trim(), '90px', 'My Picks sizing is unchanged');
    const tile = '#bracketCard [data-focus-card="0"]', allCards = '#bracketCard [data-focus-card="-1"]';
    equal(all('#bracketCard .glass').length, App.state.cards.length + 1, 'one tile per card plus All cards');
    equal(q(allCards).getAttribute('aria-pressed'), 'true', 'all cards is selected by default');
    check(visible('#showProjected') && !visible('#clearReal'), 'pin controls are shown only in pin mode');
    click('#entryMode [data-entry="real"]');
    check(!visible('#showProjected') && !visible('#clearPins') && visible('#clearReal'), 'record mode shows only real-result tools');
    click('#entryMode [data-entry="pin"]');
    click('#showProjected');
    equal(App.state.single.jumpRound, 4, 'R4 blocks the unprojected bracket');
    check(!visible('#bracketNext'), 'Swiss round jump is hidden on desktop');
    click('#showProjected');
    check(!visible('#scenarioWeight'), 'slider starts collapsed');
    click('.bracket-model summary');
    check(visible('#scenarioWeight'), 'model disclosure exposes the blend slider');
    click('.bracket-model summary');
    const beforeFocus = q('#bracketCard').getBoundingClientRect();
    q(tile).focus(); click(tile);
    const afterFocus = q('#bracketCard').getBoundingClientRect();
    const actions = q('.bracket-card-actions').getBoundingClientRect();
    check(actions.right <= afterFocus.left && actions.bottom > afterFocus.top, 'what-if actions appear on the left of the card tiles');
    check(Math.abs(beforeFocus.left - afterFocus.left) < 1 && Math.abs(beforeFocus.top - afterFocus.top) < 1, 'card tiles do not shift');
    equal(q('.bracket-card-actions').getAnimations().length, 0, 'reduced motion skips the fade');
    equal(q(tile).getAttribute('aria-pressed'), 'true', 'card tile focuses its card');
    equal(document.activeElement, q(tile), 'focus stays on selected tile');
    check(text(tile).includes('/10'), 'what-if score appears on the tile');
    check(visible('#bracketExplore'), 'focused card exposes Explore outcomes');
    click(allCards);
    check(!visible('#bracketExplore'), 'All cards clears focus');
    click(tile);
    const before = smoke.invariants();
    click('#bracketExplore');
    await wait(() => visible(example('hit')) && visible(example('miss')), 'both Bracket examples');
    equal(jobs.length, 2, 'one new search for both examples');
    equal(jobs.at(-1).directions, ['hit', 'miss'], 'autonomous request directions');
    click(example('hit')); preview(24);
    click(example('miss')); preview(24);
    check(text('#bracketScore-miss').includes('4 correct'), 'miss selected');
    click(summary);
    check(visible(show) && !visible(trigger), 'contextual summary still available without a shortcut at 50%');
    click(show); preview(24);
    equal(jobs.length, 2, '50% handoffs also reuse search');
    equal(smoke.invariants(), before, 'both examples preserved draft and other state');
  });

  phase = 'phone preview and touch Back to draft';
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
  const point = await evaluate(async () => {
    const { q, check, equal, visible, select, all, board, back, wait } = smoke;
    await wait(() => visible('#bracketRound'), 'usual phone round selector');
    select('#bracketRound', '5');
    equal(all(`${board} [data-round-column]:not([hidden])`).map((el) => el.dataset.roundColumn), ['5'], 'phone shows one round');
    check(q(`${board} [data-round-column="5"] .match button`).getBoundingClientRect().height >= 44, 'phone tap targets stay full size');
    check(document.documentElement.scrollWidth <= innerWidth + 1, 'phone page does not overflow');
    q(back).scrollIntoView({ block: 'center', behavior: 'instant' });
    const rect = q(back).getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await evaluate(async () => {
    await smoke.wait(() => smoke.visible('#bracketCard') && !smoke.q('#tab-bracket').classList.contains('is-hypothesis-preview'), 'touch returns to draft');
    smoke.equal(smoke.invariants(), window.before, 'Back to draft preserves saved pin and state');
    smoke.click('#showProjected');
    smoke.select('#bracketRound', '1');
    smoke.equal(smoke.text('#bracketNext'), 'Jump to R4', 'Swiss round jump is retained on phones');
    smoke.click('#bracketNext');
    smoke.equal(smoke.q('#bracketRound').value, '4', 'jump selects the open round');
    smoke.click('#showProjected');
    const title = smoke.q('.bracket-head .titles').getBoundingClientRect();
    const focusRow = smoke.q('#bracketCardFocus').getBoundingClientRect();
    smoke.check(focusRow.top >= title.bottom && focusRow.right <= innerWidth, 'card focus stacks and fits on phones');
    smoke.page('picks'); smoke.odds(9900);
    document.activeElement?.blur();
    smoke.equal(getComputedStyle(smoke.q(smoke.trigger)).opacity, '1', 'touch shortcut stays visible without hover');
  });
  await cdp('Emulation.clearDeviceMetricsOverride');
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: false });

  phase = 'partial Live, replay, comparison, and stale slices';
  await evaluate(async () => {
    const { check, equal, visible, text, click, page, odds, jobs, pause, wait, trigger, close, r3, navi } = smoke;
    const { state } = App;
    page('picks'); odds(9900);
    pause(true);
    let count = jobs.length;
    state.results.set(navi, 9);
    App.renderTimeline(); App.renderPickem();
    await wait(() => jobs.length > count && jobs.at(-1).steps > 0, 'partial Live proof check yielded');
    const liveJob = jobs.at(-1);
    equal(liveJob.fixed, [...r3, [navi, 9]], 'Live includes an unfinished R4 result');
    App.setViewingPoint(3, { exact: true });
    const steps = liveJob.steps;
    pause(false);
    await wait(() => visible(trigger), 'replay proof check');
    equal(liveJob.steps, steps, 'stale Live proof check canceled');
    equal(jobs.at(-1).fixed, r3, 'R3 replay excludes partial R4');
    click('#timeline [data-compare]'); click('#timeline [data-point="0"]'); click('#timeline [data-point="3"]');
    equal(App.timelineRange(), [0, 3], 'Picks lock-to-R3 comparison');
    equal(text('.tracking-value'), '99.0%', 'destination headline despite 50% baseline');
    await wait(() => visible(trigger), 'comparison proof check');
    click(trigger);
    state.target = 6; App.renderPickem();
    check(!visible('#ticketHypothesis-0'), 'target change closes a stale summary');
    state.target = 5;
    click('#timeline [data-live]');
    state.results.delete(navi); App.renderPickem();
    await wait(() => visible(trigger), 'restored Live proof');
    click(trigger); click(close);
  });
  phase = 'bounded Bracket status and contextual ticket while editing';
  await evaluate(async () => {
    const { check, visible, text, click, page, limit, wait, summary, show, close, trigger, ticket } = smoke;
    page('picks'); click('#editPicks');
    page('bracket'); click('#bracketCard [data-focus-card="0"]');
    limit(0); click('#bracketExplore');
    await wait(() => visible(summary), 'bounded result');
    check(text('#bracketStatus-miss').includes('search limit') && !visible('#bracketHypothesis-example-miss'), 'bounded miss remains inconclusive');
    click(summary);
    check(visible(ticket) && !visible(trigger) && !visible(show), 'contextual summary does not expose a builder shortcut');
    click(close); click('#editPicks'); limit(undefined);
  });
  phase = 'rounded endpoint rare hit and Picks lock snapshot';
  await evaluate(async () => {
    const { equal, check, visible, text, click, page, odds, jobs, wait, trigger, ticket, show, close, example, preview } = smoke;
    page('picks');
    App.state.target = 8;
    odds(120);
    await wait(() => visible(trigger), 'bust proof with a 1.2% headline');
    equal(text(trigger), 'How could this still hit?', 'proved bust exposes the hit action at 1.2%');
    odds(1);
    equal(text('.tracking-value'), App.pct(0), 'nonzero estimate rounds to zero');
    click(trigger);
    await wait(() => visible(show), 'rare hit witness');
    check(text(ticket).includes('simulation estimate, not a guarantee'), 'rounded estimate caveat');
    equal(text(`${ticket} .hypothesis-score b`), 'Example hit · 8 correct (target: 8)', 'rare hit score');
    const singles = smoke.all(`${ticket} .hypothesis-direction.miss .hypothesis-condition`);
    equal(singles.length, 5, 'every one-match bust is visible as a pill');
    check(singles.every((condition) => condition.querySelectorAll('li').length === 1 && condition.querySelector('.hypothesis-round').textContent === 'R4'),
      'single-match busts are separate conditions');
    equal(smoke.all(`${ticket} .hypothesis-direction.hit .hypothesis-requirements li`).length, 5, 'all five shared results are shown for this narrow hit');
    click(close);
    App.state.target = 5;
    odds(9900);
    App.setViewingPoint(0, { exact: true });
    await wait(() => jobs.at(-1).fixed.length === 0 && jobs.at(-1).done, 'Picks lock background check');
    check(!visible(trigger), 'no shortcut before a short condition is proved');
    page('bracket'); click('#bracketCard [data-focus-card="0"]'); click('#bracketExplore');
    await wait(() => visible(example('miss')), 'Picks lock example');
    equal(jobs.at(-1).fixed, [], 'Picks lock uses no recorded results');
    check(text('#bracketHypothesisHeading').includes('Picks lock'), 'Picks lock heading');
    click(example('miss')); preview(0);
    click('#bracketHypothesis-back');
    equal(App.state.replay, 0, 'Back to draft keeps Picks lock');
  });
  assert.deepEqual(errors, [], 'uncaught browser exceptions and console errors');
  console.log('Hypothesis smoke passed: Singapore ticket/proof, handoffs, Bracket draft, EN/PT, keyboard/phone, Live/replay and cancellation.');
} catch (error) {
  console.error(`Hypothesis smoke failed (${phase}): ${error.message}`);
  if (errors.length) console.error('Browser errors:\n' + errors.join('\n'));
  process.exitCode = 1;
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    await cdp('Browser.close', {}, 1000).catch(() => {});
    socket.close();
  }
  await Promise.race([exited, sleep(1500, undefined, { ref: false })]);
  if (browser.pid && browser.exitCode == null && browser.signalCode == null) {
    if (windows) await new Promise((resolve) => execFile('taskkill', ['/pid', String(browser.pid), '/t', '/f'], { timeout: 3000 }, resolve));
    browser.kill();
    await Promise.race([exited, sleep(3000, undefined, { ref: false })]);
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
