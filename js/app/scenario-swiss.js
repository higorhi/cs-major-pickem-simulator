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
  const scenarioRoundName = (round) => isPlayoffs() ? t(playoffRoundKeys[round - 1]) : t("tracking.roundShort", { n: round });
  const compactBracket = matchMedia("(max-width: 600px)");
  const realEntry = () => !compactBracket.matches && state.single.entry === "real";
  const realOpenRound = () => state.single.openRound ?? App.completeRounds() + 1;
  const bracketLayout = () => preview?.layout ?? state.single.bracketLayout;
  const editBracketLayout = () => bracketLayout() ?? (state.single.bracketLayout = { round: null, overview: false });
  const displayedRound = () => bracketLayout()?.round ?? initialBracketRound;
  const roundList = () => compactBracket.matches && !bracketLayout()?.overview;
  const bracketFlow = () => preview ?? state.single;
  let initialBracketRound;
  const currentBracket = () => $(isPlayoffs() ? "pbracket" : "bracket");

  function applyBracketPresentation(bracket) {
    const list = roundList(), compact = compactBracket.matches;
    const round = displayedRound();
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

  function renderBracketPresentation(bracket, initialRound, roundNames, preserveLayout = false) {
    initialBracketRound = initialRound;
    if (compactBracket.matches && !preserveLayout) editBracketLayout().round ??= initialRound;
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
    if (preview || !btn || btn.disabled || btn.getAttribute("aria-disabled") === "true" || state.replay != null) return;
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

  function scenarioSide(m, i, seed = "", reveal = "", pins = state.single.forced, readOnly = false) {
    const { a, key, round, winner, chance, fixed } = m;
    const name = state.teams[i].name, won = winner === i;
    const kind = !won ? "" : fixed ? "real" : pins.get(key) === i ? "pin" : "projected";
    const markerKey = readOnly ? (fixed ? "hypothesis.recorded" : "hypothesis.hypothetical")
      : { real: "bracket.realMarker", pin: "bracket.pickMarker", projected: "bracket.projectionMarker" }[kind];
    const marker = kind ? t(markerKey) : "";
    const realMode = !readOnly && realEntry();
    const unsettled = realMode && round > realOpenRound();
    const official = fixed && state.shippedResults.has(key);
    const title = readOnly ? name : state.replay != null ? t("bracket.replayReadOnly") : official ? t("drawer.officialTitle")
      : realMode ? (unsettled ? t(isPlayoffs() ? "bracket.unsettledPo" : "bracket.unsettledSwiss", { round, open: realOpenRound() })
        : t(won ? "bracket.removeReal" : "bracket.markReal", { team: name }))
      : fixed ? (compactBracket.matches ? "" : t("bracket.realWon", { team: state.teams[winner].name }))
      : t(kind === "pin" ? "bracket.unpin" : "bracket.pin", { team: name });
    const rated = App.modelReady();
    const probability = fixed || !rated ? null : i === a ? chance : 1 - chance;
    const odds = probability == null ? "" : pct(probability, 0);
    const cls = [kind && `winner-${kind}`, fixed && !won && "real-lost", unsettled && "unsettled"].filter(Boolean).join(" ");
    // Keep read-only tiles focusable so keyboard users can inspect their result and odds.
    return `<button type="button" data-key="${key}" data-team="${i}" data-round="${round}" class="${cls}" style="--v:${(probability ?? 0).toFixed(2)}"
      ${reveal ? `data-bracket-reveal="${esc(reveal)}" data-bracket-ready` : ""}
      ${readOnly ? 'aria-disabled="true"' : state.replay != null || official || unsettled || (fixed && !realMode) ? "disabled" : ""}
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
    return state.cards.map((card, c) => {
      const slot = card.slots.findIndex((teams) => teams.includes(team));
      if (slot < 0) return "";
      const ok = S.SLOT_HIT[slot][finish[team]] === 1;
      return `<span class="pickbadge ${ok ? "ok" : "no"}" data-bracket-card="${c}" title="${th(ok ? "bracket.badgeOk" : "bracket.badgeNo", { card: card.name, slot: App.slotName(slot) })}">${esc(App.cardTag(card))}</span>`;
    }).join("");
  }

  function renderScenario(animate = false) {
    renderBracketHypothesis({ refresh: true, animate });
    App.namedDrafts?.render();
    if (App.simulatable(state.stage) && isPlayoffs()) App.renderPlayoffScenario(animate);
  }

  function renderDraftSwiss(animate, preserveLayout) {
    const bracket = $("bracket"), restoreFocus = preserveBracketFocus(bracket);
    const reveal = prepareBracketMotion(bracket, animate, $("board"));
    const view = bracketView();
    const blocker = view.res === view.manual && view.manual.openRound <= SWISS_LAYOUT.length ? view.manual.openRound : null;
    Object.assign(state.single, paintSwissBracket(bracket, view, state.single.forced, blocker));
    renderSwissPresentation(bracket, blocker ?? Math.min(realOpenRound(), SWISS_LAYOUT.length), preserveLayout);
    renderScenarioToolbar(bracket, blocker);
    restoreFocus();
    reveal();
  }

  function renderSwissPresentation(bracket, initialRound, preserveLayout) {
    renderBracketPresentation(bracket, initialRound,
      [...SWISS_LAYOUT.map((_, i) => scenarioRoundName(i + 1)), t("bracket.result")], preserveLayout);
  }

  function paintSwissBracket(bracket, { res, manualKeys }, pins, blocker = null, readOnly = false) {
    const { trace, finish, wins, losses } = res;

    const bestOf = S.SERIES_RULES[seriesRule()];
    const unresolved = blocker == null ? 0 : trace.filter((m) => m.round === blocker && m.winner === null).length;

    const rounds = SWISS_LAYOUT.map((groups, index) => {
      const round = index + 1;
      const matches = trace.filter((m) => m.round === round);
      const picked = matches.filter((m) => m.fixed || pins.get(m.key) === m.winner).length;
      const blocked = blocker != null && round > blocker;
      const waiting = blocked ? t("bracket.waitSwiss", { n: unresolved, round: scenarioRoundName(round) }) : "";
      const jump = blocked ? `<button type="button" class="btn small bracket-round-jump" data-round-jump="${blocker}" data-round-list-only hidden>${esc(t("bracket.goRound", { round: scenarioRoundName(blocker) }))}</button>` : "";
      const progress = matches.length ? ` <span class="num">${App.fmtInt(picked)}/${App.fmtInt(matches.length)}</span>` : "";
      return `<div class="round" data-round-column="${round}"><h3 tabindex="-1" data-round-focus="${round}">${scenarioRoundName(round)}${progress}</h3>
        ${waiting ? `<p class="bracket-round-hint" ${round > blocker + 1 ? `data-round-list-only hidden` : ""}>${esc(waiting)}</p>${jump}` : ""}<div class="groups">${groups.map(([w, l, count]) => {
        const record = `${w}–${l}`, bo = bestOf(w, l);
        const inGroup = matches.filter((m) => m.record === record);
        return `<div class="group"><h4>${record}<small class="${bo > 1 ? "bo3" : ""}">${t("common.bo", { n: bo })}</small></h4>${inGroup.map((m) =>
          `<div class="match ${m.fixed ? "is-real" : ""} ${manualKeys.has(m.key) ? "" : "projected-fixture"}" data-bracket-reveal="match:${m.key}">${scenarioSide(m, m.a, "", "", pins, readOnly)}${scenarioSide(m, m.b, "", "", pins, readOnly)}</div>`).join("")}${EMPTY_MATCH.repeat(Math.max(0, count - inGroup.length))}</div>`;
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
    const flow = state.teams.flatMap((_, team) => {
      const route = [...bracket.querySelectorAll(`[data-team="${team}"]`)];
      return route.slice(0, -1).map((from, i) => ({
        team, from, to: route[i + 1], win: trace.find((m) => m.key === from.dataset.key).winner === team,
      }));
    });
    // Aggregate individual team moves into group-to-group ribbons.
    const ribbons = [];
    for (const { from, to, win } of flow) {
      const g1 = from.closest(".group"), g2 = to.closest(".group");
      const found = ribbons.find((r) => r.from === g1 && r.to === g2 && r.win === win);
      if (found) found.count++; else ribbons.push({ from: g1, to: g2, win, count: 1 });
    }
    return { flow, ribbons, focused: null };
  }

  /** Playoff scores stay in the header; Swiss scores live on the card tiles. */
  function renderWhatIf() {
    const reach = state.single.result?.reach;
    const cards = state.cards.map((card, c) => ({ card, c })).filter(({ card }) => card.picks && S.isPlayoffCardValid(card.picks));
    $("whatifScores").innerHTML = reach && cards.length ? `<span class="whatif-k">${t("bracket.onThis")}</span>` + cards.map(({ card, c }) => {
      const h = S.playoffHits(card.picks, S.outcomeCode(reach, 0));
      return `<span class="whatif-card"><i class="swatch-dot" style="background:${App.CARD_COLORS[c % App.CARD_COLORS.length]}"></i>${esc(card.name)} <b class="num">${h.qf + h.sf + h.champ}/7</b></span>`;
    }).join("") : "";
  }

  // The preview owns its pins, layout, and canvas flow; none belong to the draft.
  let focusedCard = null, focusStage = "";
  let preview = null, previewNeedsFocus = false;
  const outcomeDirections = ["hit", "miss"];
  const bracketHypothesis = () => state.stage?.type === "swiss" && App.simulatable(state.stage)
    ? App.hypothesis?.current("bracket") : null;
  const copy = (key) => t(`hypothesis.${key}`);
  const hypothesisMarkup = new WeakMap();

  function paintHypothesis(node, html) {
    if (hypothesisMarkup.get(node) === html) return;
    node.innerHTML = html;
    hypothesisMarkup.set(node, html);
  }

  function bracketCardControls(panel) {
    let controls = $("bracketCardFocus");
    if (controls) return controls;
    controls = document.createElement("div");
    controls.id = "bracketCardFocus";
    controls.className = "bracket-card-focus";
    controls.innerHTML = `<h3 class="eyebrow" id="bracketCardLabel"></h3>
      <div class="bracket-card-row">
        <div class="bracket-card-tiles" id="bracketCard" role="group" aria-labelledby="bracketCardLabel"></div>
        <div class="bracket-card-actions">
          <span class="status" id="bracketDraftScore" role="status"></span>
          <button type="button" class="btn small hypothesis-trigger" id="bracketExplore" aria-controls="bracketHypothesis" aria-expanded="false"></button>
        </div>
      </div>`;
    panel.querySelector(".bracket-head").append(controls);
    $("bracketCard").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-focus-card]");
      if (!button) return;
      const card = state.cards[Number(button.dataset.focusCard)] ?? null;
      if (card === focusedCard) return;
      focusedCard = card;
      if (bracketHypothesis()) App.hypothesis.close();
      else renderBracketHypothesis();
    });
    $("bracketExplore").addEventListener("click", () => {
      if (bracketHypothesis()?.card === focusedCard) App.hypothesis.close();
      else if (focusedCard && App.hypothesis?.canExplore(focusedCard)) App.hypothesis.start(focusedCard, "bracket");
    });
    return controls;
  }

  function updateBracketCardControls(panel, enabled, session) {
    const stage = `${state.event?.id}/${state.stage?.id}`;
    if (stage !== focusStage || !enabled || !state.cards.includes(focusedCard)) focusedCard = null;
    focusStage = stage;
    const controls = enabled ? bracketCardControls(panel) : $("bracketCardFocus");
    if (!controls) return;
    controls.hidden = !enabled;
    if (!enabled) return;
    const index = state.cards.indexOf(focusedCard);
    $("bracketCardLabel").textContent = copy("card");
    const tiles = $("bracketCard"), finish = state.single.result?.finish;
    const focusedIndex = tiles.contains(document.activeElement) ? document.activeElement.dataset.focusCard : undefined;
    const tile = (c, name, score = "") => `<button type="button" class="bracket-card-tile glass" data-focus-card="${c}"
        style="--card-color:${App.CARD_COLORS[c] ?? "var(--accent)"}">
      ${c < 0 ? "" : '<i class="swatch-dot" aria-hidden="true"></i>'}<span>${esc(name)}</span>
      ${score ? `<b class="num" title="${esc(copy("draftScore"))}">${score}</b>` : ""}</button>`;
    paintHypothesis(tiles, tile(-1, copy("allCards")) + state.cards.map((card, c) => {
      const score = finish && S.isCardValid(card.slots) ? `${App.fmtInt(S.hitsFor(finish, S.flattenCard(card.slots)))}/${App.fmtInt(S.TOTAL_PICKS)}` : "";
      return tile(c, card.name, score);
    }).join(""));
    for (const button of tiles.children) button.setAttribute("aria-pressed", String(+button.dataset.focusCard === index));
    if (focusedIndex !== undefined && !tiles.contains(document.activeElement)) {
      (tiles.querySelector(`[data-focus-card="${focusedIndex}"]`) || tiles.querySelector('[aria-pressed="true"]'))?.focus({ preventScroll: true });
    }
    const explore = $("bracketExplore");
    explore.textContent = copy("explore");
    explore.hidden = !focusedCard || !App.hypothesis?.canExplore(focusedCard);
    explore.setAttribute("aria-expanded", String(!!session && session.card === focusedCard));

    paintCardFocus(index);
    const score = $("bracketDraftScore");
    score.hidden = !focusedCard || !!finish;
    const text = copy("draftIncomplete");
    if (score.textContent !== text) score.textContent = text;
  }

  function paintCardFocus(index) {
    const bracket = $("bracket");
    bracket.classList.toggle("has-card-focus", index >= 0);
    bracket.querySelectorAll("[data-bracket-card]").forEach((badge) => {
      badge.classList.toggle("is-card-focused", +badge.dataset.bracketCard === index);
    });
  }

  function renderPreviewSwiss(session, opening) {
    const bracket = $("bracket"), restoreFocus = preserveBracketFocus(bracket);
    prepareBracketMotion(bracket, false);
    const res = runBracketView(session.fixed, preview.pins);
    const manualKeys = new Set(res.trace.map((m) => m.key));
    bracket.classList.remove("real-entry", "replaying");
    Object.assign(preview, paintSwissBracket(bracket, { res, manualKeys }, preview.pins, null, true));
    paintCardFocus(state.cards.indexOf(session.card));
    renderSwissPresentation(bracket, preview.layout.round);
    if (!opening) restoreFocus();
  }

  function renderPreviewLegend(panel, active) {
    for (const [kind, key] of [["pin", active ? "hypothesis.hypothetical" : "bracket.pickMarker"],
      ["real", active ? "hypothesis.recorded" : "bracket.realMarker"]]) {
      const label = panel.querySelector(`.bracket-legend .winner-${kind} [data-i18n]`);
      label.dataset.i18n = key;
      label.textContent = t(key);
    }
    panel.querySelector(".bracket-legend .winner-projected").hidden = active;
    $("whatifScores").hidden = active;
  }

  function pickPreviewRound(session, trace) {
    const proof = session.result?.proofs?.[session.direction];
    if (proof?.length && proof.every(({ key, winner }) => trace.some((m) => m.key === key && m.winner === winner))) {
      return proof[0].round;
    }
    return trace.find((m) => !m.fixed)?.round ?? 1;
  }


  function bindBracketHypothesis(host) {
    host.innerHTML = `<section class="panel hypothesis-panel" aria-labelledby="bracketHypothesisHeading">
      <p id="bracketPreviewLabel" class="hypothesis-preview-label" hidden></p>
      <h2 id="bracketHypothesisHeading" tabindex="-1"></h2>
      <div class="hypothesis-directions">${outcomeDirections.map((direction) => `<section class="hypothesis-direction ${direction}">
        <h3 id="bracketOutcome-${direction}"></h3><div class="hypothesis-proof" id="bracketProof-${direction}"></div>
        <div id="bracketRequirements-${direction}"></div><div class="hypothesis-score" id="bracketScore-${direction}"></div>
        <span id="bracketStatus-${direction}" role="status"></span><div id="bracketAction-${direction}"></div>
      </section>`).join("")}</div>
      <div class="hypothesis-actions" id="bracketHypothesisNav"></div>
    </section>`;
    host.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-hypothesis-action]");
      if (!button || !bracketHypothesis()) return;
      const { hypothesisAction: action, direction } = button.dataset;
      if (action === "example") App.hypothesis.openExample(direction);
      if (action === "from-winner") App.hypothesis.findMissFromWinner();
      if (action === "find") App.hypothesis.findOther(direction);
      if (action === "back") App.hypothesis.backToDraft();
      if (action === "ticket") App.hypothesis.toTicket();
      if (action === "close") App.hypothesis.close();
    });
  }

  function hypothesisButton(action, label, direction = "", pressed = null) {
    return `<button type="button" class="btn" id="bracketHypothesis-${action}${direction ? `-${direction}` : ""}"
      data-hypothesis-action="${action}" data-direction="${direction}"${pressed === null ? "" : ` aria-pressed="${pressed}"`}>${esc(label)}</button>`;
  }

  function renderBracketHypothesis({ refresh = false, animate = false } = {}) {
    const host = $("bracketHypothesis"), tab = $("tab-bracket");
    const panel = $("bracketMain");
    if (!host || !tab || !panel) return;
    const enabled = state.stage?.type === "swiss" && App.simulatable(state.stage);
    const session = bracketHypothesis();
    const trace = session?.preview
      ? session.result?.examples?.[session.direction]?.trace ?? session.assumptionTrace ?? null : null;
    const priorPreview = preview;
    const opening = !!trace && !priorPreview;
    const changingExample = !!trace && trace !== priorPreview?.trace;
    const previousFocus = document.activeElement;
    const focusedInHost = host.contains(previousFocus);
    const scroll = $("board").closest(".bracket-scroll");
    const focusedInPreview = priorPreview && (focusedInHost || scroll.contains(previousFocus)
      || $("bracketPhone").contains(previousFocus) || previousFocus === document.body);
    if (opening) {
      preview = { layout: { round: null, overview: false }, focused: null, flow: [], ribbons: [],
        draftScroll: scroll.scrollLeft, opener: `bracketHypothesis-example-${session.direction}` };
      previewNeedsFocus = true;
    }
    if (changingExample) {
      preview.trace = trace;
      preview.pins = new Map(trace.filter((m) => !m.fixed).map((m) => [m.key, m.winner]));
      preview.layout.round = session.assumption?.round ?? pickPreviewRound(session, trace);
    }
    if (!trace) {
      preview = null;
      previewNeedsFocus = false;
    }
    tab.classList.toggle("is-hypothesis-preview", !!preview);
    $("namedDraftActions").hidden = !enabled || !!preview;
    host.hidden = !session;
    if (preview || priorPreview) renderPreviewLegend(panel, !!preview);

    if (preview) {
      if (changingExample || refresh) renderPreviewSwiss(session, opening);
      if (opening) {
        scroll.scrollLeft = 0;
        if (session.assumption && !roundList()) {
          const column = $("bracket").querySelector(`[data-round-column="${session.assumption.round}"]`);
          if (column) scroll.scrollLeft = Math.max(0, column.getBoundingClientRect().right - scroll.getBoundingClientRect().right + 8);
        }
      }
    } else {
      if (enabled && (refresh || priorPreview)) renderDraftSwiss(animate && !priorPreview, !!priorPreview);
      if (priorPreview) scroll.scrollLeft = priorPreview.draftScroll;
      updateBracketCardControls(panel, enabled, session);
    }
    const visibleControl = (el) => el?.isConnected && !el.disabled && !el.closest("[hidden]");
    const draftFallback = () => [$("bracketExplore"), $("bracketCard")?.querySelector('[aria-pressed="true"]'), $("bracketRound"), $("showProjected"),
      document.querySelector('.tab-btn[data-tab="bracket"]')].find(visibleControl);
    if (!session) {
      const removedCardControl = previousFocus?.matches('[data-focus-card], #bracketExplore') && !visibleControl(previousFocus);
      if (!tab.hidden && (focusedInHost || focusedInPreview || removedCardControl)) {
        draftFallback()?.focus({ preventScroll: true });
      }
      return;
    }

    if (!$("bracketHypothesisHeading")) bindBracketHypothesis(host);
    const { heading, proofHTML, requirementsHTML, exampleHTML, statusText, outcomeLabel, sectionLabel } = App.hypothesis;
    const title = $("bracketHypothesisHeading");
    title.textContent = heading(session);
    const previewLabel = $("bracketPreviewLabel");
    previewLabel.textContent = session.assumption
      ? t("watch.assumed", { team: state.teams[session.assumption.winner].name }) : copy("preview");
    previewLabel.hidden = !trace;
    if (trace) title.setAttribute("aria-describedby", previewLabel.id);
    else title.removeAttribute("aria-describedby");
    for (const direction of outcomeDirections) {
      const selected = !!trace && session.direction === direction;
      $(`bracketOutcome-${direction}`).parentElement.hidden = !!session.assumption && direction === "hit";
      $(`bracketOutcome-${direction}`).textContent = sectionLabel(direction);
      paintHypothesis($(`bracketProof-${direction}`), proofHTML(session, direction));
      paintHypothesis($(`bracketRequirements-${direction}`), requirementsHTML(session, direction));
      const score = $(`bracketScore-${direction}`);
      score.toggleAttribute("data-selected-example", selected);
      paintHypothesis(score, selected ? exampleHTML(session, direction) : "");
      const status = $(`bracketStatus-${direction}`);
      const found = !!session.result?.examples?.[direction];
      const canFind = !session.assumption && !session.pending && session.result?.statuses?.[direction] === "not-requested";
      const label = outcomeLabel(direction);
      const message = found ? label : statusText(session, direction);
      status.classList.toggle("hypothesis-found", found);
      if (status.textContent !== (message || "")) status.textContent = message || "";
      paintHypothesis($(`bracketAction-${direction}`), found
        ? hypothesisButton("example", label, direction, trace ? session.direction === direction : null)
        : session.assumption && direction === "miss" && !!trace && !session.pending && !session.result
          ? hypothesisButton("from-winner", t("watch.findMiss"), direction)
          : canFind ? hypothesisButton("find", copy(direction === "hit" ? "findHit" : "findMiss"), direction) : "");
    }
    paintHypothesis($("bracketHypothesisNav"),
      (trace ? hypothesisButton("back", copy("backDraft")) : "") +
      (session.assumption || (session.result && !session.pending)
        ? hypothesisButton("ticket", session.assumption || session.fromWatch ? t("watch.return") : t("hypothesis.ticket")) : "") +
      hypothesisButton("close", t("hypothesis.close")));


    if (tab.hidden) return;
    if (trace && previewNeedsFocus) {
      previewNeedsFocus = false;
      title.focus();
    } else if (!trace && focusedInPreview) {
      const opener = $(priorPreview.opener);
      (visibleControl(opener) ? opener : draftFallback())?.focus({ preventScroll: true });
    } else if (focusedInHost && (document.activeElement !== previousFocus || !visibleControl(previousFocus))) {
      const replacement = previousFocus.id && $(previousFocus.id);
      (visibleControl(replacement) ? replacement : title).focus({ preventScroll: true });
    }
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
    const currentRound = round ?? containingRound(prev) ?? String(displayedRound() ?? "");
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
      if (preview) {
        const selected = bracket.querySelector(`[data-round-focus="${displayedRound()}"]`);
        [same, nearby, heading, selected, $("bracketHypothesisHeading")].find(usable)?.focus({ preventScroll: true });
        return;
      }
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
    $("showProjected").closest("label").hidden = realMode;
    $("clearPins").hidden = replay || realMode || (!isPlayoffs() && !s.forced.size);
    $("clearPins").disabled = !s.forced.size;
    $("undoPins").hidden = replay || realMode || !s.undoPins;
    s.jumpRound = blocker;
    const next = $("bracketNext");
    next.hidden = blocker == null || (!isPlayoffs() && !compactBracket.matches);
    next.textContent = next.hidden ? "" : t("bracket.goRound", { round: feeder?.label ?? scenarioRoundName(blocker) });
    next.dataset.feederJump = feeder?.id ?? "";
    $("draftWarning").hidden = !s.draftUnavailable;
    $("entryMode").hidden = compactBracket.matches || replay;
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
    const message = [replay ? t("bracket.replayReadOnly") : realMode ? App.roundT("bracket.realHint", Math.min(realOpenRound(), lastRound)) : "", App.noticeText(s.notice), pinNotice].filter(Boolean).join(" ");
    if (note.firstChild?.textContent !== message) note.replaceChildren(document.createTextNode(message), latest);
    note.closest(".results-bar").hidden = !message && latest.hidden;
    $("dataWarnings").hidden = !state.dataWarnings.length;
    $("dataWarnings").innerHTML = state.dataWarnings.map((w) => `<div>⚠ ${esc(dataWarningText(w))}</div>`).join("");
    $("clearReal").hidden = compactBracket.matches || replay || (!isPlayoffs() && !realMode) || !App.ownResults().size;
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
      editBracketLayout().round = +target.closest("[data-round-column]").dataset.roundColumn;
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
    const { focused, ribbons, flow } = bracketFlow();

    // Default view: one wide arrow per record-to-record move (e.g. 0–0 → 1–0).
    ctx.globalAlpha = focused === null ? 1 : 0.07;
    for (const { from, to, win, count } of ribbons) {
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
    for (const { team, from, to, win } of flow) {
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
    const flow = bracketFlow();
    if (team === flow.focused) return;
    flow.focused = team;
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
    $("resultsNote").closest(".results-bar").after(phone);
    $("bracketRound").addEventListener("change", (e) => {
      editBracketLayout().round = +e.currentTarget.value;
      applyBracketPresentation(currentBracket());
    });
    $("bracketViewSwitch").addEventListener("click", () => {
      const layout = editBracketLayout();
      layout.overview = !layout.overview;
      applyBracketPresentation(currentBracket());
    });
    $("bracketRealResults").addEventListener("click", (e) => {
      if (!preview && state.replay == null) App.openResults(e.currentTarget);
    });
    compactBracket.addEventListener("change", () => {
      if (!state.stage || !App.simulatable(state.stage)) return;
      const bracket = currentBracket();
      const activeRound = document.activeElement?.closest("[data-round-column]");
      if (roundList() && bracket.contains(activeRound)) editBracketLayout().round = +activeRound.dataset.roundColumn;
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
      if (preview || !App.modelReady() || realEntry()) return;
      state.single.projected = e.target.checked;
      renderScenario();
    });
    $("clearPins").addEventListener("click", () => {
      const s = state.single;
      if (preview || state.replay != null || realEntry() || !s.forced.size) return;
      s.undoPins = new Map(s.forced);
      s.forced.clear();
      updatePins(false);
    });
    $("undoPins").addEventListener("click", () => {
      const s = state.single;
      if (preview || state.replay != null || realEntry() || !s.undoPins) return;
      for (const [key, team] of s.undoPins) if (!s.forced.has(key)) s.forced.set(key, team);
      s.undoPins = null;
      updatePins();
    });
    $("resultsNote").addEventListener("click", (e) => {
      if (e.target.closest("#bracketLatest") && state.replay != null) App.setViewingPoint(App.completeRounds());
    });
    $("bracketNext").addEventListener("click", (e) => { if (!preview) jumpToBlocker(e.currentTarget.dataset.feederJump); });
    $("entryMode").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-entry]"); if (!btn || preview || state.replay != null || compactBracket.matches) return;
      state.single.entry = btn.dataset.entry; state.single.notice = ""; renderScenario();
    });
    $("clearReal").addEventListener("click", () => {
      const own = App.ownResults().size;
      if (preview || state.replay != null || !own || !confirm(t("bracket.confirmClear", { n: own }))) return;
      state.results = new Map(state.shippedResults);
      updateRealResults(false);
    });
  }

  Object.assign(App, { notice, dataWarningText, seriesRule, renderWhatIf, renderBracketPresentation, renderScenarioToolbar, settleResults, realRecords, setRealResult, cardBadgesFor, renderScenario, renderBracketHypothesis, drawRibbon, drawFlow, highlightTeam, bindScenarioControls, reconcileBracketPins, bracketView, scenarioSide, scenarioScores, scenarioRoundName, editBracketMatch, preserveBracketFocus, prepareBracketMotion, jumpToBlocker });
})();
