/* Scenario page for Swiss stages: single bracket, real results entry, flow ribbons. */
(() => {
  "use strict";

  const App = window.App;
  const { S, N, $, esc, pct, t, th, state, scoresHTML, teamChip, save, requestMany, activeResults } = App;
  const notice = (key, values = {}) => ({ key, values });
  // ------------------------------------------------------------ real results

  const seriesRule = () => state.stage.series;
  const neutralProb = () => state.teams.map(() => state.teams.map(() => 0.5));
  const scenarioScores = (i) => App.modelReady() ? scoresHTML(i) : "";

  /** Drops real results whose pairing is no longer settled; returns how many were removed. */
  function settleResults() {
    const { kept, removed, openRound } = state.stage.type === "playoffs" ? S.settleBracket(state.results)
      : S.settleFixed(neutralProb(), state.results, seriesRule());
    state.results = kept;
    state.single.openRound = openRound;
    return removed;
  }

  /** Real W-L per team from the settled real results. */
  function realRecords() {
    const wins = new Array(N).fill(0), losses = new Array(N).fill(0);
    for (const [key, winner] of activeResults()) {
      const [, a, b] = key.split(":").map(Number);
      wins[winner]++; losses[winner === a ? b : a]++;
    }
    return { wins, losses };
  }

  const playoffRoundKeys = ["round.qfs", "round.sfs", "round.final"];
  const isPlayoffs = () => state.stage.type === "playoffs";
  const scenarioRoundName = (round) => isPlayoffs() ? t(playoffRoundKeys[round - 1]) : t("round.n", { n: round });
  const compactBracket = matchMedia("(max-width: 600px)");
  const realEntry = () => !compactBracket.matches && state.single.entry === "real";
  const realOpenRound = () => state.single.openRound ?? App.completeRounds() + 1;
  const bracketLayout = () => (state.single.bracketLayout ??= { round: null, overview: false });
  const roundList = () => compactBracket.matches && !bracketLayout().overview;
  const currentBracket = () => $(isPlayoffs() ? "pbracket" : "bracket");

  function applyBracketPresentation(bracket) {
    const list = roundList(), compact = compactBracket.matches;
    const { round } = bracketLayout();
    $("tab-bracket").classList.toggle("is-round-list", list);
    $("bracketPhone").hidden = !compact;
    const select = $("bracketRound");
    select.hidden = !list;
    select.value = round ?? "";
    const view = $("bracketViewSwitch");
    view.textContent = t(list ? "bracket.fullOverview" : "bracket.roundList");
    [select, view].forEach((el) => el.setAttribute("aria-controls", bracket.id));
    bracket.querySelectorAll("[data-round-column]").forEach((el) => { el.hidden = list && +el.dataset.roundColumn !== round; });
    bracket.querySelectorAll("[data-round-list-only]").forEach((el) => { el.hidden = !list; });
    $("flow").hidden = list;
    if (!isPlayoffs()) {
      if (list) highlightTeam(null);
      else drawFlow();
    }
  }

  function renderBracketPresentation(bracket, initialRound, roundNames) {
    if (compactBracket.matches) bracketLayout().round ??= initialRound;
    const select = $("bracketRound");
    select.setAttribute("aria-label", t("bracket.selectRound"));
    select.replaceChildren(...roundNames.map((label, i) => new Option(label, i + 1)));
    applyBracketPresentation(bracket);
  }

  function runBracketView(fixed, forced, projected = false) {
    const rated = App.modelReady();
    const prob = rated ? state.model.prob : neutralProb();
    projected &&= rated;
    if (isPlayoffs()) {
      const run = projected ? S.runBracketScenario : S.runPartialBracketScenario;
      return run(prob, { fixed, forced, rounds: state.stage.rounds, mode: "chalk" });
    }
    const run = projected ? S.runScenario : S.runPartialScenario;
    return run(prob, { fixed, forced, series: seriesRule(), mode: "chalk" });
  }

  function bracketView() {
    const s = state.single, fixed = activeResults(), forced = realEntry() ? null : s.forced;
    const manual = runBracketView(fixed, forced);
    const res = App.modelReady() && s.projected && !realEntry() ? runBracketView(fixed, forced, true) : manual;
    s.result = res;
    return { res, manual, manualKeys: new Set(manual.trace.map((m) => m.key)) };
  }

  /** External callers reconcile an installed model; local edits never reconcile a replay. */
  function reconcileBracketPins({ modelCommit = true } = {}) {
    const s = state.single;
    if ((!modelCommit && state.replay != null) || !s.forced.size) return 0;
    const trace = runBracketView(state.results, s.forced, true).trace;
    // Every pin excluded by this trace was unused (absent or superseded by a real result).
    // Removing those pins cannot change any of the winners that produced the trace.
    const valid = new Set(trace.filter((m) => !m.fixed).map((m) => m.key));
    const removed = [];
    for (const key of s.forced.keys()) {
      if (valid.has(key)) continue;
      s.forced.delete(key);
      removed.push(+key.split(":")[0]);
    }
    if (removed.length) {
      s.pinNotice = { n: removed.length, rounds: [...new Set(removed)].sort((a, b) => a - b) };
      App.saveBracketDraft();
    }
    return removed.length;
  }

  function setRealResult(key, team) {
    if (state.replay != null || state.shippedResults.has(key)) return;
    const match = runBracketView(state.results, null).trace.find((m) => m.key === key);
    if (!match || match.round > realOpenRound() || (match.a !== team && match.b !== team)) return;
    if (state.results.get(key) === team) state.results.delete(key); else state.results.set(key, team);
    updateRealResults();
  }

  function updateRealResults(animate = true) {
    const removed = settleResults();
    state.single.notice = removed ? notice("notice.cleared", { n: removed }) : "";
    state.single.pinNotice = null;
    reconcileBracketPins({ modelCommit: false });
    save();
    App.refreshResolvedEvent?.();
    renderScenario(animate);
    App.renderPickem();
    if (App.modelReady()) requestMany(0);
  }

  function editBracketMatch(btn) {
    if (!btn || btn.disabled || state.replay != null) return;
    const { key, team: index } = btn.dataset, team = +index;
    // Ignore a stale control if the viewport changed before the bracket was repainted.
    const realMode = realEntry();
    if (realMode !== !!btn.closest(".real-entry")) return;
    if (realMode) { setRealResult(key, team); return; }
    const s = state.single;
    const match = s.result?.trace.find((m) => m.key === key);
    if (!match || match.fixed || (match.a !== team && match.b !== team)) return;
    if (s.forced.get(key) === team) s.forced.delete(key); else s.forced.set(key, team);
    s.undoPins = null;
    updatePins();
  }

  function updatePins(animate = true) {
    state.single.notice = "";
    state.single.pinNotice = null;
    if (!reconcileBracketPins({ modelCommit: false })) App.saveBracketDraft();
    renderScenario(animate);
  }

  function scenarioSide(m, i, seed = "", reveal = "") {
    const { a, key, round, winner, chance, fixed } = m;
    const name = state.teams[i].name, won = winner === i;
    const kind = !won ? "" : fixed ? "real" : state.single.forced.get(key) === i ? "pin" : "projected";
    const markerKey = { real: "bracket.realMarker", pin: "bracket.pickMarker", projected: "bracket.projectionMarker" }[kind];
    const marker = kind ? t(markerKey) : "";
    const unsettled = realEntry() && round > realOpenRound();
    const official = fixed && state.shippedResults.has(key);
    const title = state.replay != null ? t("bracket.replayReadOnly") : official ? t("drawer.officialTitle")
      : realEntry() ? (unsettled ? t(isPlayoffs() ? "bracket.unsettledPo" : "bracket.unsettledSwiss", { round, open: realOpenRound() })
        : t(won ? "bracket.removeReal" : "bracket.markReal", { team: name }))
      : fixed ? (compactBracket.matches ? "" : t("bracket.realWon", { team: state.teams[winner].name }))
      : t(kind === "pin" ? "bracket.unpin" : "bracket.pin", { team: name });
    const rated = App.modelReady();
    const probability = fixed || !rated ? null : i === a ? chance : 1 - chance;
    const odds = probability == null ? "" : pct(probability, 0);
    const cls = [kind && `winner-${kind}`, fixed && !won && "real-lost", unsettled && "unsettled"].filter(Boolean).join(" ");
    return `<button type="button" data-key="${key}" data-team="${i}" data-round="${round}" class="${cls}" style="--v:${(probability ?? 0).toFixed(2)}"
      ${reveal ? `data-bracket-reveal="${esc(reveal)}" data-bracket-ready` : ""}
      ${state.replay != null || official || unsettled || (fixed && !realEntry()) ? "disabled" : ""}
      aria-pressed="${won && (kind === "pin" || kind === "real")}" aria-label="${esc([name, odds, marker].filter(Boolean).join(" · "))}"
      title="${esc([marker, title].filter(Boolean).join(" · "))}">${seed}${teamChip(i)}${rated ? `<span class="odds">${odds}</span>` : ""}${scenarioScores(i)}${kind ? '<span class="bracket-winner-icon" aria-hidden="true"></span>' : ""}</button>`;
  }

  // ------------------------------------------------------------ scenario (single bracket)

  // [wins, losses, matches] in display order. Pairings aren't known until the prior round settles.
  const SWISS_LAYOUT = [
    [[0, 0, 8]], [[1, 0, 4], [0, 1, 4]], [[2, 0, 2], [1, 1, 4], [0, 2, 2]],
    [[2, 1, 3], [1, 2, 3]], [[2, 2, 3]],
  ];
  const FINISH_SLOTS = [2, 3, 3, 3, 3, 2]; // indexed by S.FINISHES
  const EMPTY_TEAM = '<div class="endpoint bracket-empty-team" aria-hidden="true"></div>';
  const EMPTY_MATCH = `<div class="match bracket-empty-match" aria-hidden="true">${EMPTY_TEAM}${EMPTY_TEAM}</div>`;

  const bracketAnimations = new Set();
  const revealSelector = "[data-bracket-reveal]";

  function prepareBracketMotion(bracket, interactive, box = bracket) {
    const canAnimate = interactive && box.animate && !App.reducedMotion();
    const from = canAnimate ? box.getBoundingClientRect().height : 0;
    bracketAnimations.forEach((animation) => animation.cancel());
    bracketAnimations.clear();
    if (!from) return () => {};

    const previous = new Map([...bracket.querySelectorAll(revealSelector)]
      .map((node) => [node.dataset.bracketReveal, node.hasAttribute("data-bracket-ready")]));
    return () => {
      const to = box.getBoundingClientRect().height;
      if (!to || !previous.size) return;
      const play = (node, frames) => {
        const animation = node.animate(frames, { duration: 950, easing: "cubic-bezier(.22, .61, .36, 1)" });
        bracketAnimations.add(animation);
        animation.onfinish = () => bracketAnimations.delete(animation);
      };
      if (Math.abs(to - from) > 1) {
        // The Swiss board's ResizeObserver keeps its canvas sized to the animation.
        play(box, [from, to].map((height) => ({ height: `${height}px`, overflow: "clip" })));
      }
      for (const node of bracket.querySelectorAll(revealSelector)) {
        const wasReady = previous.get(node.dataset.bracketReveal);
        if (wasReady !== undefined && (wasReady || !node.hasAttribute("data-bracket-ready"))) continue;
        // Leave shells (and Swiss flow anchors) stationary while their contents appear.
        const targets = node.matches(".match, .endpoint, .champion") ? node.children : [node];
        for (const target of targets) play(target, [
          { opacity: 0, transform: "translateY(5px)" }, { opacity: 1, transform: "translateY(0)" },
        ]);
      }
    };
  }

  function cardBadgesFor(team, finish) {
    return state.cards.map((card) => {
      const slot = card.slots.findIndex((teams) => teams.includes(team));
      if (slot < 0) return "";
      const ok = S.SLOT_HIT[slot][finish[team]] === 1;
      return `<span class="pickbadge ${ok ? "ok" : "no"}" title="${th(ok ? "bracket.badgeOk" : "bracket.badgeNo", { card: card.name, slot: App.slotName(slot) })}">${esc(App.cardTag(card))}</span>`;
    }).join("");
  }

  function renderScenario(animate = false) {
    if (isPlayoffs()) { App.renderPlayoffScenario(animate); return; }
    const s = state.single;
    const bracket = $("bracket"), restoreFocus = preserveBracketFocus(bracket);
    const reveal = prepareBracketMotion(bracket, animate, $("board"));
    const { res, manual, manualKeys } = bracketView();
    const { trace, finish, wins, losses } = res;
    const blocker = res === manual && manual.openRound <= SWISS_LAYOUT.length ? manual.openRound : null;
    const bestOf = S.SERIES_RULES[seriesRule()];
    const unresolved = blocker == null ? 0 : trace.filter((m) => m.round === blocker && m.winner === null).length;

    const rounds = SWISS_LAYOUT.map((groups, index) => {
      const round = index + 1;
      const matches = trace.filter((m) => m.round === round);
      const picked = matches.filter((m) => m.fixed || s.forced.get(m.key) === m.winner).length;
      const blocked = blocker != null && round > blocker;
      const waiting = blocked ? t("bracket.waitSwiss", { n: unresolved, round: scenarioRoundName(round) }) : "";
      const jump = blocked ? `<button type="button" class="btn small bracket-round-jump" data-round-jump="${blocker}" data-round-list-only hidden>${esc(t("bracket.goRound", { round: scenarioRoundName(blocker) }))}</button>` : "";
      const progress = matches.length ? ` <span class="num">${App.fmtInt(picked)}/${App.fmtInt(matches.length)}</span>` : "";
      return `<div class="round" data-round-column="${round}"><h3 tabindex="-1" data-round-focus="${round}">${scenarioRoundName(round)}${progress}</h3>
        ${waiting ? `<p class="bracket-round-hint" ${round > blocker + 1 ? `data-round-list-only hidden` : ""}>${esc(waiting)}</p>${jump}` : ""}<div class="groups">${groups.map(([w, l, count]) => {
        const record = `${w}–${l}`, bo = bestOf(w, l);
        const inGroup = matches.filter((m) => m.record === record);
        return `<div class="group"><h4>${record}<small class="${bo > 1 ? "bo3" : ""}">${t("common.bo", { n: bo })}</small></h4>${inGroup.map((m) =>
          `<div class="match ${m.fixed ? "is-real" : ""} ${manualKeys.has(m.key) ? "" : "projected-fixture"}" data-bracket-reveal="match:${m.key}">${scenarioSide(m, m.a)}${scenarioSide(m, m.b)}</div>`).join("")}${EMPTY_MATCH.repeat(Math.max(0, count - inGroup.length))}</div>`;
      }).join("")}</div></div>`;
    }).join("");

    const byFinish = S.FINISHES.map(() => []);
    const decidedFinish = finish ?? Array.from(wins, (w, team) => w === 3 ? losses[team] : losses[team] === 3 ? 5 - w : null);
    decidedFinish.forEach((code, team) => { if (code !== null) byFinish[code].push(team); });
    const results = `<div class="round" data-round-column="6"><h3 tabindex="-1" data-round-focus="6">${t("bracket.result")}</h3>
      <div class="groups">${S.FINISHES.map((label, code) => {
        const teams = byFinish[code];
        const endpoints = teams.map((i) => `<div class="endpoint" tabindex="0" data-team="${i}" data-round="6" data-bracket-reveal="finish:${code}:${i}">
          ${teamChip(i)}${scenarioScores(i)}<span class="pickbadges">${cardBadgesFor(i, decidedFinish)}</span></div>`).join("");
        const empty = EMPTY_TEAM.repeat(Math.max(0, FINISH_SLOTS[code] - teams.length));
        return `<div class="group ${code < 3 ? "qualified" : "eliminated"}"><h4>${label}<small>${t(code < 3 ? "bracket.qualified" : "bracket.out")}</small></h4>
          <div class="eps">${endpoints}${empty}</div></div>`;
      }).join("")}</div></div>`;
    bracket.innerHTML = rounds + results;
    bracket.classList.remove("tracing");
    s.focused = null;
    s.flow = state.teams.flatMap((_, team) => {
      const route = [...bracket.querySelectorAll(`[data-team="${team}"]`)];
      return route.slice(0, -1).map((from, i) => ({
        team, from, to: route[i + 1], win: trace.find((m) => m.key === from.dataset.key).winner === team,
      }));
    });
    // Aggregate individual team moves into group-to-group ribbons.
    const ribbons = [];
    for (const { from, to, win } of s.flow) {
      const g1 = from.closest(".group"), g2 = to.closest(".group");
      const found = ribbons.find((r) => r.from === g1 && r.to === g2 && r.win === win);
      if (found) found.count++; else ribbons.push({ from: g1, to: g2, win, count: 1 });
    }
    s.ribbons = ribbons;
    renderBracketPresentation(bracket, blocker ?? Math.min(realOpenRound(), SWISS_LAYOUT.length),
      [...SWISS_LAYOUT.map((_, i) => scenarioRoundName(i + 1)), t("bracket.result")]);
    renderScenarioToolbar(bracket, blocker);
    renderWhatIf();
    restoreFocus();
    reveal();
  }

  /** Each card's score on the bracket shown (what-if), on the Bracket page. */
  function renderWhatIf() {
    const res = state.single.result;
    const playoffs = state.stage.type === "playoffs";
    const cards = state.cards.map((card, c) => ({ card, c })).filter(({ card }) => (playoffs ? card.picks && S.isPlayoffCardValid(card.picks) : card.slots && S.isCardValid(card.slots)));
    const complete = playoffs ? res?.reach != null : res?.finish != null;
    $("whatifScores").innerHTML = complete && cards.length ? `<span class="whatif-k">${t("bracket.onThis")}</span>` + cards.map(({ card, c }) => {
      let score, of;
      if (playoffs) { const h = S.playoffHits(card.picks, S.outcomeCode(res.reach, 0)); score = h.qf + h.sf + h.champ; of = 7; }
      else { score = S.hitsFor(res.finish, S.flattenCard(card.slots)); of = 10; }
      return `<span class="whatif-card"><i class="swatch-dot" style="background:${App.CARD_COLORS[c % App.CARD_COLORS.length]}"></i>${esc(card.name)} <b class="num">${score}/${of}</b></span>`;
    }).join("") : "";
  }

  /** Text of one event data warning ({ code, values } from the data checks). */
  function dataWarningText({ code, values }) {
    if (code === "newerData") return t("warn.newerData");
    const v = { ...values, round: values.playoffs ? t("round.po" + values.round) : t("round.n", { n: values.round }) };
    return t(values.playoffs ? "warn.badBracketResult" : "warn.badSwissResult", v);
  }

  function preserveBracketFocus(bracket) {
    const prev = document.activeElement;
    const inside = bracket.contains(prev);
    const toolbar = ["showProjected", "clearPins", "undoPins", "clearReal", "bracketLatest", "bracketNext", "bracketRound", "bracketViewSwitch", "bracketRealResults"].includes(prev?.id)
      || $("entryMode").contains(prev);
    const { key, team, round, roundFocus, feederFocus, feederJump, roundJump } = prev?.dataset ?? {};
    const containingRound = (el) => el?.closest("[data-round-column]")?.dataset.roundColumn;
    const currentRound = round ?? containingRound(prev) ?? String(bracketLayout().round ?? "");
    const usable = (el) => el && !el.disabled && !el.closest("[hidden]");
    return () => {
      if (!inside && !toolbar) return;
      if (document.activeElement === prev && usable(prev)) return;
      const items = (selector) => [...bracket.querySelectorAll(selector)];
      const same = inside ? items("[data-team], [data-round-focus], [data-feeder-focus], [data-feeder-jump], [data-round-jump]").find((el) => {
        const d = el.dataset;
        if (team !== undefined) return d.team === team && d.key === key && d.round === round;
        if (roundFocus !== undefined) return d.roundFocus === roundFocus;
        if (feederFocus !== undefined) return d.feederFocus === feederFocus;
        if (containingRound(el) !== currentRound) return false;
        if (roundJump !== undefined) return d.roundJump === roundJump;
        return feederJump !== undefined && d.feederJump === feederJump;
      }) : prev.id ? $(prev.id) : null;
      const nearby = items("button[data-round]:not(:disabled)").find((el) => el.dataset.round === currentRound);
      const heading = items("[data-round-focus]").find((el) => el.dataset.roundFocus === currentRound);
      const draftFallback = prev.id === "clearPins" ? $("undoPins") : prev.id === "undoPins" ? $("clearPins") : null;
      [same, nearby, heading, draftFallback, $("bracketLatest"), $("bracketRound"), $("bracketViewSwitch"), $("showProjected"), $("entryMode").querySelector('button[aria-pressed="true"]'), $("scenarioWeight")]
        .find(usable)?.focus({ preventScroll: true });
    };
  }

  /** Mode buttons, real-results note, warnings and replay controls shared by both formats. */
  function renderScenarioToolbar(bracketEl, blocker = null, feeder = null) {
    const s = state.single, realMode = realEntry(), replay = state.replay != null;
    const lastRound = isPlayoffs() ? 3 : 5;
    const rated = App.modelReady();
    $("scenarioLede").textContent = t(rated ? (isPlayoffs() ? "bracket.ledePlayoffs" : "bracket.ledeSwiss")
      : (isPlayoffs() ? "bracket.manualPlayoffs" : "bracket.manualSwiss"));
    $("showProjected").checked = rated && !realMode && !!s.projected;
    $("showProjected").disabled = !rated || realMode;
    $("clearPins").hidden = replay || realMode;
    $("clearPins").disabled = !s.forced.size;
    $("undoPins").hidden = replay || realMode || !s.undoPins;
    s.jumpRound = blocker;
    const next = $("bracketNext");
    next.hidden = blocker == null;
    next.textContent = next.hidden ? "" : t("bracket.goRound", { round: feeder?.label ?? scenarioRoundName(blocker) });
    next.dataset.feederJump = feeder?.id ?? "";
    $("draftWarning").hidden = !s.draftUnavailable;
    $("entryMode").hidden = compactBracket.matches;
    const results = $("bracketRealResults");
    results.textContent = t("bracket.entryReal");
    results.hidden = replay;
    $("entryMode").querySelectorAll("button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.entry === s.entry));
      b.disabled = replay;
    });
    bracketEl.classList.toggle("real-entry", realMode);
    const pinNotice = s.pinNotice && t("notice.pinsCleared", { n: s.pinNotice.n, rounds: s.pinNotice.rounds.map(scenarioRoundName).join(", ") });
    const note = $("resultsNote");
    const latest = $("bracketLatest") ?? document.createElement("button");
    latest.id = "bracketLatest";
    latest.type = "button";
    latest.classList.add("btn", "small");
    latest.textContent = t("timeline.backToLatest");
    latest.hidden = !replay;
    note.textContent = [replay ? t("bracket.replayReadOnly") : realMode ? App.roundT("bracket.realHint", Math.min(realOpenRound(), lastRound)) : "", App.noticeText(s.notice), pinNotice].filter(Boolean).join(" ");
    note.append(" ", latest);
    $("dataWarnings").hidden = !state.dataWarnings.length;
    $("dataWarnings").innerHTML = state.dataWarnings.map((w) => `<div>⚠ ${esc(dataWarningText(w))}</div>`).join("");
    $("clearReal").hidden = compactBracket.matches || replay || !App.ownResults().size;
    bracketEl.classList.toggle("replaying", replay);
    App.renderTimeline();
    if (App.resultsDrawerOpen()) App.renderResultsDrawer();
  }

  function jumpToBlocker(feeder, round = state.single.jumpRound) {
    const bracket = currentBracket();
    const target = feeder ? bracket.querySelector(`[data-feeder-focus="${feeder}"]`)
      : bracket.querySelector(`[data-round-focus="${round}"]`);
    if (!target) return;
    if (roundList()) {
      bracketLayout().round = +target.closest("[data-round-column]").dataset.roundColumn;
      applyBracketPresentation(bracket);
    }
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
    target.focus({ preventScroll: true });
  }

  /** One wide arrow between two record groups; its width grows with the number of teams that make the move. */
  function drawRibbon(ctx, x1, y1, x2, y2, width, rgb) {
    const half = width / 2, headHalf = half + 6;
    const head = Math.max(8, Math.min(16, (x2 - x1) * 0.3));
    const bodyEnd = x2 - head, mid = (x1 + bodyEnd) / 2;
    const gradient = ctx.createLinearGradient(x1, 0, x2, 0);
    gradient.addColorStop(0, `rgba(${rgb},.10)`);
    gradient.addColorStop(1, `rgba(${rgb},.42)`);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(x1, y1 - half);
    ctx.bezierCurveTo(mid, y1 - half, mid, y2 - half, bodyEnd, y2 - half);
    ctx.lineTo(bodyEnd, y2 - headHalf);
    ctx.lineTo(x2, y2);
    ctx.lineTo(bodyEnd, y2 + headHalf);
    ctx.lineTo(bodyEnd, y2 + half);
    ctx.bezierCurveTo(mid, y2 + half, mid, y1 + half, x1, y1 + half);
    ctx.closePath();
    ctx.fill();
  }

  function drawFlow() {
    const board = $("board"), canvas = $("flow");
    if (canvas.hidden) return;
    const bounds = board.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const density = window.devicePixelRatio || 1;
    canvas.width = Math.round(bounds.width * density);
    canvas.height = Math.round(bounds.height * density);
    const ctx = canvas.getContext("2d");
    ctx.scale(density, density);
    const focused = state.single.focused;

    // Default view: one wide arrow per record-to-record move (e.g. 0–0 → 1–0).
    ctx.globalAlpha = focused === null ? 1 : 0.07;
    for (const { from, to, win, count } of state.single.ribbons) {
      const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      const toResult = to.classList.contains("qualified") || to.classList.contains("eliminated");
      // Winners leave through the upper part of a group, losers through the lower part (and vice versa on arrival).
      const x1 = a.right - bounds.left, y1 = a.top + a.height * (win ? 0.3 : 0.7) - bounds.top;
      const x2 = b.left - bounds.left - 1, y2 = b.top + b.height * (toResult ? 0.5 : win ? 0.7 : 0.3) - bounds.top;
      drawRibbon(ctx, x1, y1, x2, y2, 5 + count * 1.9, win ? "53,201,138" : "240,104,122");
    }

    // Highlighted team: its own path through the matches.
    if (focused === null) return;
    ctx.globalAlpha = 0.98;
    for (const { team, from, to, win } of state.single.flow) {
      if (team !== focused) continue;
      const a = (from.closest(".match") ?? from).getBoundingClientRect();
      const b = (to.closest(".match") ?? to).getBoundingClientRect();
      const x1 = a.right - bounds.left, y1 = a.top + a.height / 2 - bounds.top;
      const x2 = b.left - bounds.left, y2 = b.top + b.height / 2 - bounds.top;
      const mid = (x1 + x2) / 2;
      ctx.strokeStyle = ctx.fillStyle = win ? "#35c98a" : "#f0687a";
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.bezierCurveTo(mid, y1, mid, y2, x2 - 2, y2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x2 - 1, y2); ctx.lineTo(x2 - 8, y2 - 4.5); ctx.lineTo(x2 - 8, y2 + 4.5); ctx.fill();
    }
  }

  function highlightTeam(team) {
    if (roundList()) team = null;
    if (team === state.single.focused) return;
    state.single.focused = team;
    $("bracket").classList.toggle("tracing", team !== null);
    $("bracket").querySelectorAll("[data-team]").forEach((el) => el.classList.toggle("traced", team !== null && +el.dataset.team === team));
    drawFlow();
  }

  function bindScenarioControls() {
    const phone = document.createElement("div");
    phone.id = "bracketPhone";
    phone.className = "toolbar bracket-phone";
    phone.hidden = true;
    phone.innerHTML = `<select id="bracketRound" class="btn"></select>
      <button type="button" id="bracketViewSwitch" class="btn"></button>
      <button type="button" id="bracketRealResults" class="btn" aria-controls="resultsDrawer"></button>`;
    $("entryMode").closest(".results-bar").after(phone);
    $("bracketRound").addEventListener("change", (e) => {
      bracketLayout().round = +e.currentTarget.value;
      applyBracketPresentation(currentBracket());
    });
    $("bracketViewSwitch").addEventListener("click", () => {
      bracketLayout().overview = !bracketLayout().overview;
      applyBracketPresentation(currentBracket());
    });
    $("bracketRealResults").addEventListener("click", (e) => {
      if (state.replay == null) App.openResults(e.currentTarget);
    });
    compactBracket.addEventListener("change", () => {
      if (!state.stage || !App.simulatable(state.stage)) return;
      const bracket = currentBracket();
      const activeRound = document.activeElement?.closest("[data-round-column]");
      if (roundList() && bracket.contains(activeRound)) bracketLayout().round = +activeRound.dataset.roundColumn;
      renderScenario();
    });
    const b = $("bracket");
    b.addEventListener("pointerover", (e) => { const el = e.target.closest("[data-team]"); highlightTeam(el ? +el.dataset.team : null); });
    b.addEventListener("pointerleave", () => highlightTeam(null));
    b.addEventListener("focusin", (e) => { if (e.target.dataset.team !== undefined) highlightTeam(+e.target.dataset.team); });
    b.addEventListener("focusout", (e) => { if (!e.relatedTarget?.matches?.("[data-team]")) highlightTeam(null); });
    b.addEventListener("click", (e) => {
      const jump = e.target.closest("button[data-round-jump]");
      if (jump) { jumpToBlocker(null, jump.dataset.roundJump); return; }
      editBracketMatch(e.target.closest("button[data-key]"));
    });
    new ResizeObserver(drawFlow).observe($("board"));
    $("showProjected").addEventListener("change", (e) => {
      if (!App.modelReady() || realEntry()) return;
      state.single.projected = e.target.checked;
      renderScenario();
    });
    $("clearPins").addEventListener("click", () => {
      const s = state.single;
      if (state.replay != null || realEntry() || !s.forced.size) return;
      s.undoPins = new Map(s.forced);
      s.forced.clear();
      updatePins(false);
    });
    $("undoPins").addEventListener("click", () => {
      const s = state.single;
      if (state.replay != null || realEntry() || !s.undoPins) return;
      for (const [key, team] of s.undoPins) if (!s.forced.has(key)) s.forced.set(key, team);
      s.undoPins = null;
      updatePins();
    });
    $("resultsNote").addEventListener("click", (e) => {
      if (e.target.closest("#bracketLatest") && state.replay != null) App.setViewingPoint(App.completeRounds());
    });
    $("bracketNext").addEventListener("click", (e) => jumpToBlocker(e.currentTarget.dataset.feederJump));
    $("entryMode").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-entry]"); if (!btn || state.replay != null || compactBracket.matches) return;
      state.single.entry = btn.dataset.entry; state.single.notice = ""; renderScenario();
    });
    $("clearReal").addEventListener("click", () => {
      const own = App.ownResults().size;
      if (state.replay != null || !own || !confirm(t("bracket.confirmClear", { n: own }))) return;
      state.results = new Map(state.shippedResults);
      updateRealResults(false);
    });
  }

  Object.assign(App, { notice, dataWarningText, seriesRule, renderWhatIf, renderBracketPresentation, renderScenarioToolbar, settleResults, realRecords, setRealResult, cardBadgesFor, renderScenario, drawRibbon, drawFlow, highlightTeam, bindScenarioControls, reconcileBracketPins, bracketView, scenarioSide, scenarioScores, scenarioRoundName, editBracketMatch, preserveBracketFocus, prepareBracketMotion, jumpToBlocker });
})();
