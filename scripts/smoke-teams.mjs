// npm run bundle && node scripts/smoke-teams.mjs [chrome-executable]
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
const profile = await mkdtemp(join(tmpdir(), 'pickem-teams-'));
const browser = spawn(chrome, ['--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-background-networking', 'about:blank'], { stdio: 'ignore' });
let spawnError, socket, serial = 0;
const pending = new Map(), errors = [];
const exited = new Promise((resolve) => {
  browser.once('error', (error) => { spawnError = error; resolve(); });
  browser.once('exit', resolve);
});

async function until(check, label) {
  const deadline = Date.now() + 12_000;
  do {
    if (await check()) return;
    await sleep(50);
  } while (Date.now() < deadline);
  throw new Error(`Timed out: ${label}`);
}

function cdp(method, params = {}, timeout = 12_000) {
  return new Promise((resolve, reject) => {
    const id = ++serial;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timed out: ${method}`)); }, timeout);
    pending.set(id, (message) => {
      clearTimeout(timer);
      if (message.error) reject(new Error(`${method}: ${message.error.message}`));
      else resolve(message.result);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(fn, ...args) {
  const { result, exceptionDetails } = await cdp('Runtime.evaluate', {
    expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

// Exercise the published directory interface independently of the event-data rollout.
function installFixture() {
  const S = window.MajorSim;
  const resolve = S.resolveEvent;
  S.resolveEvent = (event, savedResultsForStage) => {
    const stages = event.stages.map((stage) => stage.id === 'stage-3'
      ? { ...stage, seeds: null, rankingDates: undefined } : stage);
    const views = resolve({ ...event, stages }, savedResultsForStage);
    const stage = views.get('stage-2');
    stage.ratingReady = false;
    stage.teams = stage.teams.map((team) => ({ ...team, vrs: null, hltv: null }));
    return views;
  };
  const edition = (label, asOf) => ({ asOf, source: { label, url: 'https://example.test/edition' } });
  const editions = { vrs: edition('VRS invite snapshot', '2026-11-02'), hltv: edition('HLTV world snapshot', '2026-11-01') };
  const sources = [{ label: 'Major lineup tracker', url: 'https://example.test/tracker' }];
  const players = ['One', 'Two', 'Three', 'Four', 'Five'].map((name) => ({ name }));
  const roster = { asOf: '2026-11-23', sources, players, corrections: [{
    asOf: '2026-11-28', stage: 'stage-2', sources: [{ label: 'Official substitution', url: 'https://example.test/correction' }],
    players: [...players.slice(0, 4), { name: 'Reserve', standIn: true, replaces: 'Five' }],
  }] };
  const rankings = {
    parivision: { vrs: { rank: 18, points: 2530.5 }, hltv: { rank: 22, points: 301 } },
    liquid: { vrs: { rank: 21, points: 1900 }, hltv: { rank: 12, points: 411 } },
    nip: { vrs: { rank: null, points: 3600 }, hltv: { rank: null, points: null } },
    furia: { vrs: { rank: 1, points: 2890 }, hltv: { rank: 2, points: 670 } },
  };
  const ordered = { vrs: ['furia', 'parivision', 'liquid', 'nip'], hltv: ['furia', 'liquid', 'parivision', 'nip'] };
  window.directoryCalls = [];
  S.majorTeamDirectory = (event, keys, { all, sort }) => {
    window.directoryCalls.push({ keys, all, sort });
    const included = new Set(all ? Object.keys(event.teams) : keys || []);
    const rows = [...ordered[sort], ...[...included].filter((key) => !(key in rankings)).sort()]
      .filter((key) => included.has(key)).map((key) => ({ key, ...event.teams[key],
              ...(rankings[key] ?? { vrs: { rank: null, points: null }, hltv: { rank: null, points: null } }),
              roster: key === 'parivision' ? roster : null }));
    return { rows, pending: !all && !keys, editions };
  };
  window.check = (expectation, label) => { if (!expectation) throw new Error(label); };
  window.q = (selector) => document.querySelector(selector);
  window.row = (key) => q(`[data-team-key="${key}"]`);
  window.order = () => [...q('#teamGrid').children].map((el) => el.dataset.teamKey);
  window.change = (selector, value) => {
    const control = q(selector);
    control.value = value;
    control.dispatchEvent(new Event('change', { bubbles: true }));
  };
  App.refreshResolvedEvent();
  App.setLanguage('en');
}

async function key(key, code, windowsVirtualKeyCode) {
  const params = { key, code, windowsVirtualKeyCode };
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...params, ...(key === 'Enter' ? { text: '\r' } : {}) });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
}

try {
  let port;
  await until(async () => {
    if (spawnError) throw spawnError;
    if (browser.exitCode != null) throw new Error(`Chrome exited with code ${browser.exitCode}`);
    try { port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0]; return true; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }, 'Chrome debug port');
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(5000) })).json();
  socket = new WebSocket(pages.find((page) => page.type === 'page').webSocketDebuggerUrl);
  await until(() => socket.readyState === WebSocket.OPEN, 'Chrome DevTools connection');
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description);
  });
  await cdp('Runtime.enable');
  await cdp('Network.enable');
  await cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });

  await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 2, mobile: true });
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const navigation = await cdp('Page.navigate', { url: app.href + '#singapore-2026/stage-3/teams' });
  assert.equal(navigation.errorText, undefined);
  await until(() => evaluate(() => document.readyState === 'complete' && window.App?.state.stage?.id === 'stage-3'), 'Stage 3 boot');
  assert.deepEqual(errors, [], 'errors during app boot');
  await evaluate(() => {
    const q = (selector) => document.querySelector(selector);
    assertBrowser(App.modelReady() && App.state.model?.prob.length === 16, 'shipped Stage 3 prediction model is ready');
    const scope = q('#teamsScope');
    scope.value = 'all';
    scope.dispatchEvent(new Event('change', { bubbles: true }));
    assertBrowser(q('#teamGrid').children.length === 32, 'all shipped teams are available in the all-team scope');
    assertBrowser([...q('#teamsEditions').querySelectorAll('a')].length === 2 && q('#teamsEditions').textContent.includes('2026'), 'both shipped sources available offline');
    const furia = q('[data-team-key="furia"]'), nineZ = q('[data-team-key="9z"]');
    assertBrowser([...furia.querySelectorAll('.team-rank')].map((cell) => cell.textContent).join(',') === '#2,#1', 'published pre-Stage 3 FURIA ranks');
    nineZ.querySelector('button').click();
    assertBrowser(nineZ.querySelector('.team-details').checkVisibility() && /history/i.test(nineZ.textContent), 'shipped Major lineup opens for a team outside Stage 3');
    assertBrowser(!nineZ.querySelector('.team-strength').checkVisibility(), 'a team outside Stage 3 has no model strength');
    nineZ.querySelector('button').click();
    scope.value = 'stage';
    scope.dispatchEvent(new Event('change', { bubbles: true }));
    function assertBrowser(value, message) { if (!value) throw new Error(message); }
  });
  await evaluate(installFixture);

  await evaluate(() => {
    check(App.currentPage() === 'teams' && q('#tab-teams').checkVisibility(), 'Teams deep link on pending stage');
    check(q('#pageTabs').checkVisibility() && !q('#stageEmpty').checkVisibility(), 'tabs visible, generic pending message hidden');
    check(q('#teamsEmpty').textContent.includes('All Major teams') && order().length === 0, 'pending message, no guessed field');
    change('#teamsScope', 'all');
    check(order().length === 32 && new Set(order()).size === 32 && !q('#teamsEmpty').checkVisibility(), 'all event keys once');
    check(q('#teamsEditions a').textContent === 'VRS invite snapshot', 'offline edition source label');
    q('#page-tab-teams').focus();
  });
  await key('Home', 'Home', 36);
  await evaluate(() => check(document.activeElement.id === 'page-tab-picks' && App.currentPage() === 'teams', 'Home moves focus, not selection'));
  await key('ArrowLeft', 'ArrowLeft', 37);
  await evaluate(() => check(document.activeElement.id === 'page-tab-teams', 'Left wraps to Teams'));
  await key('ArrowRight', 'ArrowRight', 39);
  await key('Enter', 'Enter', 13);
  await evaluate(() => check(App.currentPage() === 'picks' && q('#stageEmpty').checkVisibility(), 'Enter activates picks and its pending message'));
  await key('End', 'End', 35);
  await key(' ', 'Space', 32);
  await evaluate(() => {
    const tab = q('#page-tab-teams'), panel = q('#tab-teams');
    check(document.activeElement === tab && tab.tabIndex === 0 && tab.getAttribute('aria-selected') === 'true', 'Space activates Teams and keeps focus');
    check(tab.getAttribute('aria-controls') === panel.id && panel.getAttribute('aria-labelledby') === tab.id, 'linked tab and panel');
    check(getComputedStyle(tab).outlineStyle === 'solid', 'keyboard focus visible');
    check([...q('#pageTabs').querySelectorAll('[role=tab]')].every((el) => el.offsetWidth > 0 && el.offsetHeight >= 44), 'all five tabs fit phone');
  });
  await until(() => evaluate(() => {
    const active = q('#page-tab-teams').getBoundingClientRect(), pill = q('#pageTabPill').getBoundingClientRect();
    return Math.abs(active.top - pill.top) < 2 && Math.abs(active.left - pill.left) < 2 && active.width === pill.width;
  }), 'glass pill follows Teams to third row');

  async function route(hash, expected) {
    await evaluate((next) => { location.hash = next; }, hash);
    await until(() => evaluate((target) => location.hash === target && `#${App.state.event.id}/${App.state.stage.id}/${App.currentPage()}` === target, expected), expected);
  }
  const defaultStage = await evaluate(() => App.defaultStageId(App.state.event));
  await route('#teams', `#singapore-2026/${defaultStage}/teams`);
  await route('#singapore-2026/stage-1/lab', '#singapore-2026/stage-1/model');
  await route('#singapore-2026/stage-1/scenario', '#singapore-2026/stage-1/bracket');
  await route('#singapore-2026/stage-1', '#singapore-2026/stage-1/picks');

  await evaluate(() => {
    q('#page-tab-teams').click();
    change('#teamsScope', 'stage');
    check(order().length === App.state.teams.length && order()[0] === 'parivision', 'stage scope keeps only resolved keys');
    check(row('parivision').querySelector('.team-rank').textContent === '#18', 'global rank not renumbered');
    check(row('nip').querySelector('.team-rank').textContent.startsWith('—') && order().indexOf('nip') > order().indexOf('liquid'), 'unranked follows known ranks');
    check(row('nip').querySelector('.team-points').textContent === '3,600', 'points retained without rank');
    const seeded = App.state.teams;
    const model = App.state.model;
    const replay = App.state.replay;
    change('#teamsSort', 'hltv');
    check(order()[0] === 'liquid' && q('#teamsSort').value === 'hltv', 'HLTV order and selected sort');
    change('#teamsScope', 'all');
    check(window.directoryCalls.at(-1).keys === App.state.stage.keys && window.directoryCalls.at(-1).sort === 'hltv', 'passes resolved keys and chosen sort');
    check(App.state.teams === seeded && App.state.model === model && App.state.replay === replay, 'browse without changing seeded order, model or replay');
    row('parivision').querySelector('button').focus();
  });
  await key('Enter', 'Enter', 13);
  await evaluate(() => {
    const group = row('parivision'), button = group.querySelector('button');
    check(document.activeElement === button && button.getAttribute('aria-expanded') === 'true', 'keyboard disclosure retains focus');
    check(group.querySelector('.team-details').textContent.includes('Stand-in for Five'), 'confirmed stand-in');
    check(group.querySelectorAll('.team-sources a').length === 2, 'registration and correction source links');
    check(group.querySelector('.team-strength').checkVisibility(), 'eligible strength displayed');
    row('furia').querySelector('button').click();
    check(!row('furia').querySelector('.team-strength').checkVisibility(), 'no model strength outside stage');
    check(row('furia').textContent.includes('No verified Major lineup available'), 'unverified roster not fabricated');
    const strength = group.querySelector('[data-signal=vrs]');
    const oldValue = strength.textContent;
    change('#upsets', '650');
    check(strength.textContent !== oldValue && document.activeElement === button, 'model strength updates in place');
    check(q('#tab-model #adjustTable') && !q('#tab-model #teamGrid'), 'adjustments remain in Model Lab');
    const index = App.state.teams.findIndex((team) => team.key === 'parivision');
    change(`#adjustTable [data-scope=event][data-team="${index}"]`, '23');
    change(`#adjustTable [data-scope=stage][data-team="${index}"]`, '-31');
    check(App.state.adjusts[index] === -31 && App.state.eventAdjusts.parivision === 23, 'stage adjustment wins over event adjustment');
    check(App.store.readEvent(App.state.event.id).adjusts.parivision === 23 &&
      App.store.readStage(App.state.event.id, App.state.stage.id).overrides.parivision === -31, 'both adjustments are saved');
    button.scrollIntoView({ block: 'center' });
    window.teamsLocaleCheck = { order: order().join(','), top: button.getBoundingClientRect().top, model: App.state.model };
    App.setLanguage('pt-BR');
  });
  await evaluate(() => {
    const group = row('parivision'), button = group.querySelector('button');
    check(q('#page-tab-teams').textContent === 'Times' && q('#teamsScope').value === 'all' && q('#teamsSort').value === 'hltv', 'language preserves route, scope and sort');
    check(document.activeElement === button && order().join(',') === window.teamsLocaleCheck.order && App.state.model === window.teamsLocaleCheck.model, 'language preserves focus and model');
    check(Math.abs(button.getBoundingClientRect().top - window.teamsLocaleCheck.top) < 16, 'language preserves current viewing point');
    check(document.getElementById(button.getAttribute('aria-controls')).checkVisibility(), 'lineup still expanded after language change');
    check(group.textContent.includes('Substituto de Five') && group.textContent.includes('2.530,5') && group.textContent.includes('#18'), 'localized correction, global points and rank readable');
    check(q('#teamsEditions').textContent.includes('2 de nov. de 2026'), 'localized exact edition date');
    check(document.documentElement.scrollWidth === document.documentElement.clientWidth, 'no horizontal overflow at 320px');
    change('#teamsScope', 'stage');
    q('[data-stage="stage-2"]').click();
    check(App.currentPage() === 'teams' && location.hash.endsWith('/stage-2/teams'), 'stage navigation keeps Teams route');
    check(App.state.model == null && order().includes('navi') && !order().includes('heroic'), 'resolved no-odds stage replaces old rows');
    check(row('parivision').textContent.includes('2.530,5') && !row('parivision').querySelector('.team-strength').checkVisibility(), 'same published data, no stale strength');
    q('[data-stage="stage-3"]').click();
    check(order().length === 0 && q('#teamsEmpty').textContent.includes('ainda não foram definidos'), 'pending stage clears rows again');
    q('[data-stage="stage-1"]').click();
    check(row('parivision').querySelector('.team-strength').checkVisibility(), 'stage change preserves open row by team key');
    const index = App.state.teams.findIndex((team) => team.key === 'parivision');
    check(App.state.adjusts[index] === -31, 'adjustment restored on stage return');
  });
  await evaluate(() => {
    q('#page-tab-model').click();
    q('.upset-curve-detail').open = true;
    check(q('#upsetPreview').checkVisibility() && q('#upsetPreview').textContent.includes('MD1'), 'localized mobile Bo1 preview');
    check(document.documentElement.scrollWidth === document.documentElement.clientWidth, 'preview fits the phone');
    const counts = q('.sim-count').getBoundingClientRect(), seed = q('.sim-seed').getBoundingClientRect();
    check(seed.top >= counts.bottom && q('#run').getBoundingClientRect().right <= innerWidth, 'simulation controls stack without clipping on a phone');
  });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
  await evaluate(() => {
    q('#page-tab-teams').click();
    const cards = [...q('#teamGrid').children].slice(0, 5);
    check(cards.slice(0, 4).every((card) => card.offsetTop === cards[0].offsetTop) && cards[4].offsetTop > cards[0].offsetTop, 'four logo tiles per desktop row');
    for (const logo of q('#teamGrid').querySelectorAll('img.logo')) {
      const art = logo.parentElement.getBoundingClientRect(), image = logo.getBoundingClientRect();
      check(image.width > 0 && image.height > 0 && getComputedStyle(logo).objectFit === 'contain' &&
        image.top >= art.top && image.bottom <= art.bottom && image.left >= art.left && image.right <= art.right,
        `full logo fits its art frame: ${logo.closest('.team-tile').dataset.teamKey}`);
    }
    const group = row('liquid');
    group.querySelector('button').scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  const hover = await evaluate(() => {
    const rect = row('liquid').querySelector('.team-disclosure').getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...hover });
  await evaluate(() => {
    const group = row('liquid');
    check(group.querySelector('.team-tile-preview').checkVisibility() && getComputedStyle(group.querySelector('.logo')).filter.includes('blur'), 'hover previews lineup over blurred logo');
    q('#page-tab-model').click();
    const lab = q('#tab-model'), about = q('#about');
    check(lab.lastElementChild === about && about.offsetWidth === lab.offsetWidth, 'simulation explanation is the full-width final panel');
    const presets = q('#countPresets').getBoundingClientRect(), seed = q('#seed').getBoundingClientRect(), run = q('#run').getBoundingClientRect();
    check(Math.abs(seed.bottom - presets.bottom) < 1 && Math.abs(seed.bottom - run.bottom) < 1 && seed.width >= 100,
      'desktop bracket presets, seed and run button align, with room to read the seed');
    change('#upsets', '400');
    const current = q('#upsetCurrent'), curve = q('#upsetCurve');
    q('.upset-curve-detail').open = true;
    check(q('#upsetPreview').checkVisibility() && current.textContent.includes('PARIVISION') && current.textContent.includes('Liquid'), 'desktop preview uses top VRS pair');
    check(q('#upsetSamples tbody').rows.length === 66 && curve.querySelector('.upset-reference'), 'all slider values and Valve marker');
    check(q('#upsetMarker circle') && q('#upsetDefault').textContent.includes('400'), 'coincident markers both represented');
    check(q('#upsetChartGuide').textContent.includes('50%') && q('#upsetDelta').textContent.includes('0 p.p.'), 'labeled probability range and zero delta at Valve default');
    window.previewAxis = [...curve.querySelectorAll('.upset-y')].map((label) => label.textContent).join(',');
    const old = current.textContent;
    q('#upsets').focus();
    window.previousPreview = old;
  });
  await key('ArrowRight', 'ArrowRight', 39);
  await evaluate(() => {
    const current = q('#upsetCurrent');
    check(App.state.settings.vrsScale === 410 && current.textContent !== window.previousPreview && current.textContent.includes('PARIVISION') && current.textContent.includes('Liquid'), 'keyboard live odds keep pair fixed');
    check([...q('#upsetCurve').querySelectorAll('.upset-y')].map((label) => label.textContent).join(',') === window.previewAxis, 'zoomed axis stays fixed while adjusting scale');
    change('#vrsScale', '415');
    check(current.textContent.includes('415') && q('#upsetMarker circle'), 'advanced off-step uses actual value');
    change('#vrsScale', '1200');
    check(current.textContent.includes('1.200') && !q('#upsetMarker circle'), 'out-of-range shows effective value and edge marker');
    q('[data-stage="stage-2"]').click();
    check(!q('#upsetPreview').checkVisibility(), 'no stale preview on unavailable model');
  });
  const drag = await evaluate(() => {
    q('[data-stage="stage-1"]').click();
    App.setLanguage('en');
    change('#upsets', '400');
    const slider = q('#upsets');
    slider.scrollIntoView({ block: 'center', behavior: 'instant' });
    const rect = slider.getBoundingClientRect();
    window.beforeDrag = q('#upsetCurrent').textContent;
    return { from: rect.left + rect.width * 0.24, to: rect.left + rect.width * 0.65, y: rect.top + rect.height / 2 };
  });
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: drag.from, y: drag.y, button: 'left', buttons: 1, clickCount: 1 });
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: drag.to, y: drag.y, button: 'left', buttons: 1 });
  await evaluate(() => {
    const current = q('#upsetCurrent').textContent;
    check(App.state.settings.vrsScale > 500 && current !== window.beforeDrag && current.includes('PARIVISION') && current.includes('Liquid'), 'pointer drag updates odds before release without swapping teams');
  });
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: drag.to, y: drag.y, button: 'left', buttons: 0, clickCount: 1 });
  await cdp('Page.enable');
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.bannerSamples = [];
    new MutationObserver(() => {
      const strip = document.getElementById('bannerSimulation');
      const progress = document.getElementById('bannerSimProgress');
      if (!strip || strip.hidden || !progress) return;
      window.bannerSamples.push({ value: progress.value,
        compact: getComputedStyle(document.getElementById('bannerSimPercent')).display !== 'none',
        label: document.getElementById('bannerSimLabel').textContent });
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['hidden', 'value'] });
    requestAnimationFrame(function sampleCompletedRun() {
      if (!window.App?.state.many.data) return requestAnimationFrame(sampleCompletedRun);
      const strip = document.getElementById('bannerSimulation');
      window.sawSettledBanner = !strip.hidden && document.getElementById('bannerSimProgress').value === 1;
    });
  ` });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 2, mobile: true });
  await route('#singapore-2026/stage-2/picks', '#singapore-2026/stage-2/picks');
  await cdp('Page.reload');
  try {
    await until(() => evaluate(() => window.bannerSamples?.some(({ value }) => value > 0 && value < 1)), 'visible iteration progress on cold startup');
  } catch (error) {
    console.error(await evaluate(() => ({ href: location.href, stage: window.App?.state.stage?.id,
      samples: window.bannerSamples?.slice(0, 5), model: !!window.App?.state.model,
      data: !!window.App?.state.many.data, progress: window.App?.state.many.progress })), errors);
    throw error;
  }
  await until(() => evaluate(() => document.getElementById('bannerSimulation').hidden && !!App.state.many.data), 'banner disappears when odds are ready');
  assert.ok(await evaluate(() => window.bannerSamples.some(({ value, compact, label }) => value === 0 && compact && !!label)), 'compact label paints before the first batch');
  const inspectBanner = (motion) => {
    const strip = document.getElementById('bannerSimulation');
    const fill = document.getElementById('bannerSimFill');
    const meter = fill.parentElement, header = strip.closest('.topbar-inner');
    const height = () => header.getBoundingClientRect().height;
    const idleHeight = height();
    const transition = () => meter.getAnimations().find(({ transitionProperty }) => transitionProperty === 'opacity');
    const finish = (el) => el.getAnimations().forEach((animation) => animation.finish());
    const opacity = () => +getComputedStyle(meter).opacity;
    strip.hidden = false;
    if (motion !== !!transition() || height() !== idleHeight) throw new Error('progress appears without resizing the header');
    finish(meter);
    fill.style.clipPath = 'inset(0 100% 0 0)';
    fill.getBoundingClientRect();
    fill.getAnimations().forEach((animation) => animation.finish());
    fill.style.clipPath = 'inset(0 20% 0 0)';
    const sweep = fill.getAnimations().find(({ transitionProperty }) => transitionProperty === 'clip-path');
    if (motion !== !!sweep) throw new Error('the fill glides between updates unless motion is reduced');
    if (sweep) {
      sweep.pause();
      sweep.currentTime = 90;
      const box = fill.getBoundingClientRect();
      const headerBox = header.getBoundingClientRect();
      const rightInset = Number(getComputedStyle(fill).clipPath.match(/([\d.]+)%/)?.[1]);
      if (!(Math.abs(rightInset - 60) < 1 && Math.abs(box.width - headerBox.width) <= 1 && Math.abs(box.height - headerBox.height) <= 1)) {
        throw new Error('progress reveals the stationary full-header gradient rather than stretching it');
      }
      sweep.finish();
    }
    const loadedOpacity = opacity();
    strip.hidden = true;
    const closing = transition();
    if (motion !== !!closing) throw new Error('header fade respects the motion preference');
    if (closing) {
      closing.pause();
      closing.currentTime = 150;
      const mid = opacity();
      if (mid <= 0 || mid >= loadedOpacity || height() !== idleHeight) throw new Error('header fades without contracting');
      closing.finish();
    }
    if (height() !== idleHeight || opacity() !== 0) throw new Error('idle layout and glass are restored');
  };
  await evaluate(inspectBanner, false);
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await evaluate(inspectBanner, true);
  await cdp('Page.reload');
  await until(() => evaluate(() => window.sawSettledBanner === true), 'finished odds paint before the completed header fill fades');
  await until(() => evaluate(() => document.getElementById('bannerSimulation').hidden &&
    +getComputedStyle(document.querySelector('.header-sim-meter')).opacity === 0), 'completed header progress fades away');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate(inspectBanner, true);
  await evaluate(() => {
    const fill = document.getElementById('bannerSimFill');
    const select = (mode) => document.querySelector(`#backgroundChip input[value="${mode}"]`).click();
    select('crossfire');
    const standard = getComputedStyle(fill).backgroundImage;
    if (!standard.includes('rgb(47, 115, 223), rgb(221, 104, 40)')) throw new Error('Crossfire fills blue to orange');
    const palettes = ['classic', 'dust2', 'mirage', 'inferno'].map((mode) => {
      select(mode);
      return getComputedStyle(fill).backgroundImage;
    });
    if (new Set([standard, ...palettes]).size !== 5) throw new Error('every background selects its own loading palette');
    select('crossfire');
  });
  await evaluate(() => {
    const panel = document.getElementById('pickemPanel');
    if (panel.classList.contains('mode-tracking')) document.getElementById('editPicks').click();
    else App.renderPickem();
  });
  await until(() => evaluate(() => !!document.querySelector('#poolTiles > .tile')?.checkVisibility()), 'desktop builder team tiles');
  await evaluate(() => {
    const grid = document.getElementById('poolTiles');
    const hint = document.getElementById('poolHint');
    const before = grid.firstElementChild.getBoundingClientRect().width;
    hint.style.minInlineSize = `${grid.clientWidth + 48}px`;
    const row = [...grid.children].slice(0, 4).map((tile) => tile.getBoundingClientRect());
    if (row.length !== 4 || row[0].width <= before || row.some((tile) => Math.abs(tile.width - row[0].width) > 1) ||
      Math.abs(row[3].right - grid.getBoundingClientRect().right) > 1) {
      throw new Error('four equal pool tiles stretch to the panel edge when the hint widens it');
    }
    hint.style.removeProperty('min-inline-size');
  });
  assert.deepEqual(errors, [], 'browser exceptions');
  console.log('Offline smoke passed: Teams, Upsets, team picker, and startup simulation progress on phone and desktop.');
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
