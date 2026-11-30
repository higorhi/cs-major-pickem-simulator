/* Pick’Em panel: pool, card builder (drag & drop), card stats and the cards-across-VRS-weights chart. */
(() => {
  "use strict";

  const App = window.App;
  const { S, N, $, esc, pct, t, th, fmtNum, fmtDate, SWEEP, CARD_COLORS, state, scoresHTML, teamLogo, save, viewData, weightLabel, setView, activeResults } = App;
  // ------------------------------------------------------------ Pick'Em builder (drag & drop)

  const ZONES = [0, 1, 2].map((slot) => ({ slot, cls: "z" + slot, get label() { return t("picks.zone" + slot); } }));
  /** Slot name in running text: "3–0", "3–1 or 3–2", "0–3". */
  const slotName = (slot) => t("slot." + slot);
  const drag = { src: null, tile: null, startX: 0, startY: 0, pointerId: null, active: false, ghost: null, over: null, justDragged: false };
  let selected = null;      // click-to-place source, same shape as drag.src
  let focusKey = null;      // restores keyboard focus after a re-render
  let clearPlacement = null;
  const reorderAnimations = new Set();
  const compactQuery = window.matchMedia?.("(max-width: 600px)");
  const compactWidth = () => !!compactQuery?.matches;
  let compactPicker;

  const slotProbs = () => {
    const d = App.modelReady() ? viewData() : null;
    return d ? S.slotProbabilities(d.counts, d.count) : null;
  };

  function tileHTML(team, { prob = null, v = 0, zc = "", attrs = "", chips = "", removable = false, cls = "", focusable = true, decided = "open", tracking = false } = {}) {
    const name = state.teams[team].name;
    const probability = `<span class="tprob num">${decided === "correct" ? t("picks.hit") : decided === "wrong" ? t("picks.missed") : prob !== null ? pct(prob, 0) : "&nbsp;"}</span>`;
    const status = tracking ? `<span class="tracking-status">${probability}${swissDecisionHTML}</span>` : probability;
    return `<div class="tile ${cls}" ${focusable ? 'tabindex="0" role="button"' : ""} data-team="${team}" ${attrs} style="--v:${v.toFixed(2)};${zc}"
      aria-label="${esc(name)}${prob !== null ? ", " + pct(prob, 0) : ""}" title="${esc(name)}${prob !== null ? " · " + pct(prob, 1) : ""}">
      <span class="tlogo">${teamLogo(team)}</span>
      ${status}${App.modelReady() ? scoresHTML(team, "tscores") : ""}${chips}
      ${removable ? `<button class="remove" aria-label="${th("picks.removeLabel", { team: name })}" title="${t("picks.remove")}">×</button>` : ""}</div>`;
  }

  const ICON_ERASER = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>`;
  const ICON_TRASH = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;

  function maximizeHTML(card, c) {
    const tg = state.target;
    return `<div class="maxctl" role="group" aria-label="${th("max.groupLabel", { card: card.name })}">
      <button class="btn small" data-act="max" title="${t("max.title")}">${t("max.button")}</button>
      <select class="goal" aria-label="${t("max.goalLabel")}">
        <option value="p" ${state.maxGoal === "p" ? "selected" : ""}>${t("max.goalP", { n: tg })}</option>
        <option value="exp" ${state.maxGoal === "exp" ? "selected" : ""}>${t("max.goalExp")}</option>
      </select>
      <span class="tip" tabindex="0" aria-describedby="tip-${c}"><span class="tipicon" aria-hidden="true">?</span>
        <span class="tipbox" role="tooltip" id="tip-${c}">${t("max.tip", { n: tg })}</span></span>
    </div>`;
  }

  /** Clear and delete buttons of a card header (Swiss and playoff cards). */
  const cardButtonsHTML = (card, total) =>
    `<button class="iconbtn" data-act="clear" title="${th("card.clearTitle", { card: card.name })}" aria-label="${th("card.clearLabel", { card: card.name })}">${ICON_ERASER}</button>
    ${total > 1 ? `<button class="iconbtn danger" data-act="delete" title="${th("card.deleteLabel", { card: card.name })}" aria-label="${th("card.deleteLabel", { card: card.name })}">${ICON_TRASH}</button>` : ""}`;

  const heldPicksHTML = (card) => {
    const n = App.heldCardPicks?.(card) ?? 0;
    return n ? `<small class="muted">${th("card.inactive", { n })}</small>` : "";
  };

  const sourceKey = (src) => (src ? (src.type === "pool" ? `pool:${src.team}` : `${src.card}:${src.slot}:${src.pos}`) : "");

  /** Panel mode classes, lock note and the Edit picks button for the current stage and viewing point. */
  function renderMode(mode = App.cardModeNow()) {
    const panel = $("pickemPanel");
    panel.classList.toggle("mode-build", mode === "build");
    panel.classList.toggle("mode-tracking", mode === "tracking");
    panel.classList.toggle("mode-edit", mode === "edit");
    const locked = App.stageLocked();
    const date = state.stage.startDate ? fmtDate(state.stage.startDate) : t("lock.stageStart");
    $("pickemHelp").hidden = mode !== "build" || locked;
    $("editPicks").hidden = false;
    $("editPicks").textContent = t(mode === "tracking" ? "picks.edit" : "picks.doneEditing");
    $("lockNote").hidden = !locked && mode !== "tracking";
    const badge = (text, cls = "") => `<span class="lock-badge ${cls}">${text}</span>`;
    syncHTML($("lockNote"), !locked ? `${badge(t("lock.open"), "open")} ${th("lock.openNote", { date })}`
      : mode === "tracking" ? `${badge(th("lock.locked", { date }))} ${t("lock.trackingNote")}`
      : mode === "edit" ? `${badge(th("lock.locked", { date }))} ${t("lock.editNote")}`
      : `${badge(t("timeline.lock"))} ${t("lock.buildNote")}`);
    return mode;
  }

  /** Headline chances count to their new value. */
  function animateHeadlines() {
    document.querySelectorAll("#cards .countup").forEach((el) => {
      const c = el.dataset.card, to = Number(el.dataset.to);
      el.dataset.value = String(state.countLast[c] ?? to);
      App.countTo(el, to, (v) => pct(v));
      state.countLast[c] = to;
    });
  }

  /** The card being worked on: the last one touched, else the first with empty picks. */
  function activeCard() {
    if (state.activeCard != null && state.cards[state.activeCard]) return state.activeCard;
    const i = state.cards.findIndex((c) => !App.cardComplete(c));
    return i < 0 ? 0 : i;
  }
  const setActiveCard = (c) => { if (Number.isInteger(c) && state.cards[c]) state.activeCard = c; };
  const compactPickBuilder = () => $("pickemPanel").classList.contains("compact-builder");

  function renderCardSwitcher(compact) {
    const switcher = $("compactCardSwitcher"), select = $("compactActiveCard");
    switcher.hidden = !compact;
    if (!compact) return;
    setText(switcher.querySelector("span"), t("picks.activeCard"));
    syncHTML(select, state.cards.map((card, c) => `<option value="${c}">${esc(card.name)}</option>`).join(""));
    select.value = String(activeCard());
  }

  /** True while a card name is being typed: redraws wait until the field loses focus. */
  const renamingNow = () => !!document.activeElement?.matches?.("#cards input.card-name");
  let deferredRender = false, builderField, lastTracking;

  function refreshPickemTracking() {
    if (!App.modelReady() || App.cardModeNow() !== "tracking") return;
    const tracking = App.trackingContext();
    if (tracking.identity !== lastTracking?.identity || tracking.baselineRun !== lastTracking.baselineRun ||
        tracking.destinationRun !== lastTracking.destinationRun) renderPickem(tracking);
  }

  function renderPickem(currentTracking) {
    const field = JSON.stringify([state.event.id, state.stage.id, state.stage.keys, App.modelReady()]);
    const changedField = builderField !== field;
    if (changedField) {
      editModeExit?.cancel();
      editModeMotion.forEach((animation) => animation.cancel());
      builderField = field;
      deferredRender = false;
      if (drag.src) endDrag();
      selected = null;
      focusKey = null;
    }
    if (drag.active) return;
    const mode = App.cardModeNow();
    App.hypothesis?.current("picks");
    if (!changedField && renamingNow() && mode !== "tracking") { deferredRender = true; return; }
    cancelPlacement();
    const wasCompact = compactPickBuilder();
    const compact = compactWidth() && mode !== "tracking";
    const focused = document.activeElement;
    if (!changedField && mode !== "tracking" && (compact || wasCompact) && focused?.matches?.("#cards [data-pos][tabindex], #cards .compact-pick-slot")) {
      const { card, slot, pos } = focused.dataset;
      focusKey ??= `${card}:${slot}:${pos}`;
    }
    if (compactPicker && (changedField || !compact || !pickerIsCurrent(compactPicker))) {
      const { card, slot, pos } = compactPicker.target;
      if (!changedField && !compact && mode !== "tracking") focusKey = `${card}:${slot}:${pos}`;
      closeCompactPicker(false);
    }
    $("pickemPanel").classList.toggle("compact-builder", compact);
    renderMode(mode);
    const tracking = mode !== "tracking" ? null : App.modelReady() ? (currentTracking ?? App.trackingContext()) : {
      factual: true, destination: activeResults(), live: state.replay == null, endRound: App.viewingPoint(),
    };
    lastTracking = tracking;
    if (!tracking) {
      $("pickemPanel").classList.remove("mode-comparing");
      unmountTracking();
    }
    if (state.stage.type === "playoffs") {
      App.renderPlayoffCards(tracking);
      renderConsensus(mode);
      renderCardSwitcher(compact);
      if (!tracking) App.renderTrend?.(null);
      if (!compact && focused === $("compactActiveCard") && !tracking) focusActiveCardName();
      return;
    }
    renderCardSwitcher(compact);
    if (!tracking && !compact) renderSwissPool(slotProbs());
    renderSwissCards(tracking);
    renderConsensus(mode);
    renderSweep(tracking);
    if (!tracking) { animateHeadlines(); App.renderTrend?.(null); }

    if (focusKey && !tracking) {
      const [card, slot, pos] = focusKey.split(":");
      focusSwissSlot({ card, slot, pos });
    } else if (!compact && focused === $("compactActiveCard") && !tracking) focusActiveCardName();
    focusKey = null;
  }

  let consensusField, consensusRowsContext, consensusCategory = 0;

  const pickCardColor = (card) => CARD_COLORS[card % CARD_COLORS.length];

  function renderConsensus(mode, animateSelection = false) {
    const panel = $("pickConsensus");
    panel.hidden = mode !== "tracking";
    $("jumpToConsensus").hidden = panel.hidden;
    if (panel.hidden) return;
    const field = JSON.stringify([state.event.id, state.stage.id, state.stage.keys]);
    if (field !== consensusField) {
      consensusField = field;
      consensusCategory = 0;
    }
    const playoffs = state.stage.type === "playoffs";
    const labels = playoffs ? [t("consensus.champion"), t("consensus.finalist")]
      : [slotName(0), t("consensus.advance"), slotName(2)];
    const { total, categories } = playoffs ? S.playoffConsensus(state.cards) : S.swissConsensus(state.cards);
    const controls = $("pickConsensusCategories");
    controls.hidden = !total;
    const buttons = $("pickConsensusButtons");
    syncHTML(buttons, labels.map((label, i) => `<button class="consensus-category-btn" type="button" data-category="${i}">${esc(label)}</button>`).join(""));
    buttons.querySelectorAll("button").forEach((button, i) => setAttr(button, "aria-pressed", String(i === consensusCategory)));
    App.positionConsensusGlass?.(animateSelection);
    setText($("pickConsensusNote"), total ? t("consensus.total", { n: total, count: App.fmtInt(total) }) : t("consensus.empty"));

    const collator = new Intl.Collator(App.I18N.getLocale());
    const compareTeams = (a, b) => collator.compare(state.teams[a].name, state.teams[b].name);
    const ranked = [...categories[consensusCategory]].sort(([a, ca], [b, cb]) => cb.length - ca.length || compareTeams(a, b));
    const rows = $("pickConsensusRows"), rowsContext = JSON.stringify([field, consensusCategory]);
    const sameRows = rowsContext === consensusRowsContext;
    const open = new Set(sameRows ? [...rows.querySelectorAll("details[open]")].map((row) => row.dataset.team) : []);
    const focusedRow = document.activeElement?.closest("details[data-team]");
    const focusedTeam = sameRows && rows.contains(focusedRow) ? focusedRow.dataset.team : null;
    consensusRowsContext = rowsContext;
    syncHTML(rows, ranked.map(([team, cards]) => {
      const count = App.fmtInt(cards.length), denominator = App.fmtInt(total), percent = pct(cards.length / total, 0);
      const share = t("consensus.share", { count, total: denominator }), name = state.teams[team].name;
      const badges = cards.map((i) => `<span class="consensus-badge" style="--card-color:${pickCardColor(i)}" title="${esc(state.cards[i].name)}">${esc(App.cardTag(state.cards[i]))}</span>`).join("");
      const names = cards.map((i) => `<li><span class="swatch-dot" aria-hidden="true" style="background:${pickCardColor(i)}"></span>${esc(state.cards[i].name)}</li>`).join("");
      return `<li><details data-team="${team}"><summary aria-label="${esc(`${name}, ${share}, ${percent}`)}">
        <span class="consensus-team" title="${esc(name)}">
          <span class="consensus-team-logo" aria-hidden="true">${teamLogo(team)}</span>
          <span class="consensus-team-name">${esc(name)}</span>
          <span class="consensus-badges" aria-hidden="true">${badges}</span>
        </span>
        <span class="consensus-share" title="${esc(share)}"><strong>${count}/${denominator}</strong> <small>${percent}</small></span>
      </summary><ul class="consensus-card-names">${names}</ul></details></li>`;
    }).join(""));
    rows.querySelectorAll("details").forEach((row) => { row.open = open.has(row.dataset.team); });
    if (focusedTeam !== null && !rows.contains(focusedRow)) {
      const fallback = total ? controls.querySelector('[aria-pressed="true"]') : $("pickConsensusTitle");
      (rows.querySelector(`details[data-team="${focusedTeam}"] summary`) ?? fallback)?.focus({ preventScroll: true });
    }

    const callout = $("pickConsensusSplit");
    const split = playoffs ? null : S.splitPick(categories, compareTeams);
    callout.hidden = !split;
    setText(callout, split ? t("consensus.split", { team: state.teams[split.team].name,
      buckets: split.counts.flatMap((count, i) => count ? [t("consensus.splitBucket", { count: App.fmtInt(count), bucket: slotName(i) })] : []).join(" · "),
    }) : "");
  }

  function renderSwissPool(P) {
    const metric = state.poolMetric;
    // Pool
    document.querySelectorAll("#poolMetric button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.metric === metric)));
    const order = state.teams.map((_, i) => i);
    if (P) order.sort((a, b) => P[b][metric] - P[a][metric] || a - b);
    const metricMax = P ? Math.max(...P.map((p) => p[metric])) || 1 : 1;
    const active = activeCard();
    const onActive = new Set(state.cards[active] ? state.cards[active].slots.flat() : []);
    $("poolTiles").innerHTML = order.map((i) => {
      const chips = state.cards.map((c, card) => c.slots.flat().includes(i) ? `<i class="chip-card" style="--card-color:${pickCardColor(card)}" title="${th("picks.onCard", { card: c.name })}">${esc(App.cardTag(c))}</i>` : "").join("");
      const isSel = selected?.type === "pool" && selected.team === i;
      const placed = onActive.has(i);
      return tileHTML(i, { prob: P ? P[i][metric] : null, v: P ? P[i][metric] / metricMax : 0, zc: ZCOLOR[metric],
        chips: (chips ? `<span class="chips">${chips}</span>` : "") + (placed ? `<span class="placed-mark" title="${th("picks.alreadyOn", { card: state.cards[active].name })}">✓</span>` : ""),
        cls: [isSel ? "selected" : "", placed ? "placed" : ""].join(" ") });
    }).join("");
    $("poolActive").textContent = state.cards[active] ? t("picks.dimmed", { card: state.cards[active].name }) : "";
    $("pool").classList.toggle("has-sel", !!selected);
    $("poolHint").textContent = P ? t("picks.poolHint", { slot: slotName(metric) }) : App.modelReady() ? t("common.waiting") : "";

  }

  const ZCOLOR = ["--zc:var(--good)", "--zc:var(--accent)", "--zc:var(--bad)"];
  const pickHeat = (chance, swissSlot) => Math.min(1, (chance ?? 0) / (swissSlot === 0 ? 0.5 : 1));

  function compactSlotLabel(card, { slot, pos }, team) {
    const values = { card: card.name, zone: ZONES[slot].label, n: pos + 1 };
    return team < 0 ? th("picks.emptySlot", values) : th("picks.filledSlot", { ...values, team: state.teams[team].name });
  }

  const compactTeamHTML = (team) => `<span class="tlogo" aria-hidden="true">${teamLogo(team)}</span><span class="compact-pick-name">${esc(state.teams[team].name)}</span>`;

  function compactSlotHTML(card, target, team, prob, status) {
    const filled = team >= 0;
    const detail = status === "correct" ? t("picks.hit") : status === "wrong" ? t("picks.missed") : prob != null ? pct(prob, 0) : "";
    const label = compactSlotLabel(card, target, team);
    return `<button type="button" class="btn compact-pick-slot ${filled ? "filled" : ""} ${status === "open" ? "" : "pick-" + status}"
      data-card="${target.card}" data-slot="${target.slot}" data-pos="${target.pos}" style="--v:${pickHeat(prob, target.slot).toFixed(2)}" aria-haspopup="dialog" aria-label="${label}${detail ? ", " + esc(detail) : ""}">
      ${filled ? compactTeamHTML(team) : `<span class="compact-pick-name">${t("picks.chooseTeam")}</span>`}
      ${detail ? `<span class="compact-pick-detail num">${detail}</span>` : ""}</button>`;
  }

  function focusActiveCardName() {
    $("cards").querySelector(`.pcard[data-card="${activeCard()}"] .card-name`)?.focus({ preventScroll: true });
  }

  function focusSwissSlot(target) {
    const key = slotDataSelector(target);
    const el = $("cards").querySelector(`.compact-pick-slot${key}, .tile${key}[tabindex], .slot${key}[tabindex]`);
    if (el) el.focus(compactPickBuilder() ? { preventScroll: true } : undefined);
    else if (compactPickBuilder()) $("compactActiveCard").focus({ preventScroll: true });
  }

  function pickerIsCurrent({ card, slots, stage, target }) {
    return state.stage === stage && state.cards[target.card] === card && card.slots === slots && activeCard() === target.card;
  }

  function closeCompactPicker(restoreFocus = true) {
    if (!compactPicker) return;
    const { dialog, target } = compactPicker;
    compactPicker = null;
    dialog.close();
    dialog.remove();
    if (restoreFocus) focusSwissSlot(target);
  }

  function openCompactPicker(button) {
    const target = { type: "slot", card: +button.dataset.card, slot: +button.dataset.slot, pos: +button.dataset.pos };
    const card = state.cards[target.card], slots = card.slots, occupant = slots[target.slot][target.pos];
    const P = slotProbs(), placed = new Set(slots.flat());
    const order = state.teams.map((_, team) => team);
    if (P) order.sort((a, b) => P[b][target.slot] - P[a][target.slot] || a - b);
    const dialog = document.createElement("dialog");
    dialog.className = "cards-dialog compact-pick-dialog";
    dialog.style.cssText = ZCOLOR[target.slot];
    dialog.setAttribute("aria-labelledby", "compactPickTitle");
    dialog.setAttribute("aria-describedby", "compactPickContext");
    dialog.innerHTML = `<div class="compact-pick-head">
      <div><h2 id="compactPickTitle">${t("picks.chooseTeam")}</h2><p id="compactPickContext">${compactSlotLabel(card, target, occupant)}</p></div>
      <button type="button" class="btn" data-pick-cancel>${t("common.cancel")}</button></div>
      ${occupant >= 0 ? `<button type="button" class="btn compact-pick-remove" data-pick-remove aria-label="${th("picks.removeLabel", { team: state.teams[occupant].name })}">${t("picks.remove")}</button>` : ""}
      <div class="compact-pick-options">${order.map((team) => `<button type="button" class="btn compact-pick-option" data-pick-team="${team}" style="--v:${pickHeat(P?.[team][target.slot], target.slot).toFixed(2)}" ${team === occupant ? 'aria-current="true"' : ""}>
        ${compactTeamHTML(team)}${team !== occupant && placed.has(team) ? `<span class="compact-pick-detail">${t(occupant < 0 ? "picks.moveTeam" : "picks.swapTeam")}</span>` : ""}
        ${P ? `<span class="compact-pick-detail num">${pct(P[team][target.slot], 0)}</span>` : ""}</button>`).join("")}</div>`;
    compactPicker = { dialog, target, card, slots, stage: state.stage };
    dialog.addEventListener("cancel", (e) => { e.preventDefault(); closeCompactPicker(); });
    dialog.addEventListener("click", (e) => {
      const action = e.target.closest("button");
      if (!action) return;
      if (action.hasAttribute("data-pick-cancel")) { closeCompactPicker(); return; }
      if (!compactWidth() || App.cardModeNow() === "tracking" || !pickerIsCurrent(compactPicker)) { renderPickem(); return; }
      const remove = action.hasAttribute("data-pick-remove"), team = +action.dataset.pickTeam;
      if (!remove && team === occupant) { closeCompactPicker(); return; }
      closeCompactPicker(false);
      const changed = remove ? applyDrop({ ...target, team: occupant }, { type: "pool" })
        : applyDrop({ type: "pool", team }, target);
      commit(changed, card);
      focusSwissSlot({ ...target, pos: remove ? target.pos : card.slots[target.slot].indexOf(team) });
    });
    document.body.append(dialog);
    dialog.showModal();
  }

  function renderSwissCards(tracking) {
    const compact = !tracking && compactPickBuilder(), active = activeCard();
    const total = state.cards.length;
    const hypothesisCard = tracking ? null : App.hypothesis?.current("picks")?.card;
    const P = tracking ? null : slotProbs();
    const rec = !tracking && activeResults().size ? App.realRecords() : null;
    $("addCard").disabled = total >= App.MAX_CARDS;
    $("cards").classList.toggle("has-sel", !tracking && !!selected);
    const markup = () => state.cards.map((card, c) => {
      if (compact && c !== active) return "";
      const placed = card.slots.flat().filter((t) => t >= 0).length;
      const zones = ZONES.map(({ slot, label, cls }) => `<div class="zone ${cls}" data-card="${c}" data-slot="${slot}">
        <h4>${label} <em>${card.slots[slot].filter((t) => t >= 0).length}/${S.SLOT_SIZES[slot]}</em></h4>
        <div class="slotrow">${card.slots[slot].map((team, pos) => {
          const key = `${c}:${slot}:${pos}`;
          const isSel = !tracking && selected && sourceKey(selected) === key;
          const status = team >= 0 && rec ? S.pickStatus(slot, rec.wins[team], rec.losses[team]) : "open";
          if (compact) return compactSlotHTML(card, { card: c, slot, pos }, team, P?.[team]?.[slot], status);
          const mark = status === "open" ? "" : `<span class="pickmark ${status}" title="${t(status === "correct" ? "picks.alreadyCorrect" : "picks.alreadyWrong")}">${status === "correct" ? "✓" : "✗"}</span>`;
          const inner = team >= 0
            ? tileHTML(team, { prob: P ? P[team][slot] : null, decided: status, v: pickHeat(P?.[team][slot], slot),
              zc: ZCOLOR[slot], attrs: `data-card="${c}" data-slot="${slot}" data-pos="${pos}"${tracking ? ' aria-disabled="true"' : ""}`, removable: !tracking,
              cls: [isSel ? "selected" : "", status !== "open" ? "pick-" + status : ""].join(" "), chips: mark, tracking: !!tracking })
            : `<span class="slot-empty" aria-hidden="true">+</span>`;
          return `<div class="slot ${team >= 0 ? "filled" : ""}" data-card="${c}" data-slot="${slot}" data-pos="${pos}"
            ${team < 0 && !tracking ? `tabindex="0" role="button" aria-label="${th("picks.emptySlot", { card: card.name, zone: label, n: pos + 1 })}"` : ""}>${inner}</div>`;
        }).join("")}</div></div>`).join("");
      return `<article class="pcard ${c === active && total > 1 ? "active" : ""}" data-card="${c}">
        <header>
          <h3><i class="swatch-dot" style="background:${CARD_COLORS[c % CARD_COLORS.length]}"></i>${App.cardNameInput(card, c)}${placed < 10 ? ` <small class="muted num">${placed}/10</small>` : ""}${heldPicksHTML(card)}</h3>
          <div class="cstats">${tracking ? trackingStatsHTML(c, true) : cardStatsHTML(c)}</div>
          <div class="toolbar">${!App.modelReady() || S.isCardValid(card.slots) ? "" : maximizeHTML(card, c)}
          ${cardButtonsHTML(card, total)}</div>
        </header>
        ${tracking || card === hypothesisCard ? `<section class="hypothesis-ticket" id="ticketHypothesis-${c}" aria-labelledby="ticketHypothesisHeading-${c}" hidden>
          <h4 id="ticketHypothesisHeading-${c}" tabindex="-1"></h4><p role="status"></p><div class="hypothesis-ticket-details"></div>
          <div class="hypothesis-actions"><button type="button" class="btn small" data-hypothesis-close></button></div></section>` : ""}
        <div class="zones">${zones}</div></article>`;
    }).join("");
    if (!tracking) {
      $("cards").innerHTML = markup();
      const index = state.cards.indexOf(hypothesisCard);
      const el = $("cards").querySelector(`.pcard[data-card="${index}"]`);
      if (el) App.hypothesis?.updateTicket(el, hypothesisCard);
      return;
    }
    const run = runForView(tracking.destinationRun);
    const probabilities = run ? S.slotProbabilities(run.counts, run.count) : null;
    updateTrackingCards(tracking, markup, (el, card) => updateSwissCard(el, card, tracking, probabilities));
  }

  // Both formats mount once per card layout, then read the latest comparison on every update.
  let trackingMount;
  const headlineMotion = new Map(), layoutMotion = new WeakMap();
  const layoutTiming = { duration: 360, easing: "cubic-bezier(.2, .8, .2, 1)" };
  const moved = (from, to) => Math.abs(to - from) > 0.5;
  const htmlValues = new WeakMap();
  const decisionHTML = '<span class="tracking-decision" aria-hidden="true" hidden></span>';
  const swissDecisionHTML = '<span class="tracking-decision" aria-hidden="true" hidden><span class="tracking-result"></span><span class="tracking-round"></span></span>';
  const runForView = (sweep) => state.many.view === "avg" ? sweep?.pooled : sweep?.runs[state.many.view];
  const setText = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  const setAttr = (el, name, value) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };
  function syncHTML(el, html) {
    if (htmlValues.get(el) === html) return;
    el.innerHTML = html;
    htmlValues.set(el, html);
  }

  // Stats use the same templates as the builder. Preserve their value nodes when the shape matches.
  function updateStatsFragment(el, html) {
    if (htmlValues.get(el) === html) return;
    const template = document.createElement("template");
    template.innerHTML = html;
    function patch(target, source) {
      [...source.childNodes].forEach((next, i) => {
        const current = target.childNodes[i];
        if (!current) target.append(next.cloneNode(true));
        else if (current.nodeName !== next.nodeName) current.replaceWith(next.cloneNode(true));
        else if (next.nodeType === Node.TEXT_NODE) {
          if (current.data !== next.data) current.data = next.data;
        } else {
          for (const name of current.getAttributeNames()) if (!next.hasAttribute(name)) current.removeAttribute(name);
          for (const { name, value } of next.attributes) setAttr(current, name, value);
          patch(current, next);
        }
      });
      while (target.childNodes.length > source.childNodes.length) target.lastChild.remove();
    }
    patch(el, template.content);
    htmlValues.set(el, html);
  }

  // The display:contents wrappers aren't flex items; measure their actual widget children.
  function headerWidgets(header) {
    return [...header.querySelectorAll(":scope > h3, .cstats > .tracking-headline, .cstats > .trend, .tracking-extra > *, .tracking-progress > *")];
  }

  function headerLayout(header, widgets, active) {
    const rect = header.getBoundingClientRect(), positions = new Map();
    for (const widget of widgets) {
      const box = widget.getBoundingClientRect();
      if (widget.hidden || !box.width || !box.height) continue;
      positions.set(widget, { x: box.left - rect.left, y: box.top - rect.top,
        opacity: active?.has(widget) ? getComputedStyle(widget).opacity : null });
    }
    return { height: rect.height, positions };
  }

  // Measure the settled width without finishing or restarting the live CSS transitions.
  function atTrackingDestinationWidth(panel, headers, measure) {
    const transitions = [panel, ...headers.map((header) => header.parentElement)]
      .flatMap((el) => el?.getAnimations?.() ?? [])
      // Browsers can expose the logical transition under its physical property name.
      .filter((motion) => ["max-inline-size", "max-width"].includes(motion.transitionProperty) && motion.effect?.target)
      .map(({ effect }) => [effect, effect.target]);
    try {
      for (const [effect] of transitions) effect.target = null;
      return measure();
    } finally {
      for (const [effect, target] of transitions) effect.target = target;
    }
  }

  function updateTrackingHeaders(update) {
    const root = $("cards");
    const headers = [...root.querySelectorAll(".pcard > header")];
    if (!root.animate || App.reducedMotion()) {
      for (const header of headers) for (const el of [header, ...headerWidgets(header)]) layoutMotion.get(el)?.cancel();
      update();
      return;
    }

    const panel = $("pickemPanel");
    const snapshots = headers.map((header) => {
      const widgets = headerWidgets(header), active = new Map();
      for (const el of [header, ...widgets]) {
        const motion = layoutMotion.get(el);
        if (motion && (motion.playState === "running" || motion.pending)) active.set(el, motion);
      }
      return { header, widgets, visual: headerLayout(header, widgets, active), active };
    });
    let before, after, currentHeights;
    try {
      // Compare settled layouts so an identical update doesn't restart animations mid-transition.
      for (const { active } of snapshots) for (const motion of active.values()) motion.effect.target = null;
      before = atTrackingDestinationWidth(panel, headers, () => snapshots.map(({ header, widgets }) => headerLayout(header, widgets)));
      update();
      currentHeights = headers.map((header) => header.getBoundingClientRect().height);
      after = atTrackingDestinationWidth(panel, headers, () => headers.map((header) => headerLayout(header, headerWidgets(header))));
    } finally {
      for (const { active } of snapshots) for (const [el, motion] of active) motion.effect.target = el;
    }

    function animate(el, frames) {
      layoutMotion.get(el)?.cancel();
      layoutMotion.set(el, el.animate(frames, layoutTiming));
    }
    snapshots.forEach(({ header, visual, active }, i) => {
      const previous = before[i], next = after[i];
      // Hold the height even if it doesn't change when the badge wraps only at intermediate widths.
      const temporaryWrap = moved(currentHeights[i], next.height);
      if (moved(previous.height, next.height) || (temporaryWrap && !active.has(header))) {
        active.get(header)?.cancel();
        if (visual.height && next.height && (moved(visual.height, next.height) || temporaryWrap)) {
          const frame = (height) => ({ height: `${height}px`, overflow: "clip", alignContent: "start" });
          animate(header, [frame(visual.height), frame(next.height)]);
        }
      }
      for (const widget of previous.positions.keys()) if (!next.positions.has(widget)) active.get(widget)?.cancel();
      if (!previous.height || !next.height) return;
      for (const [widget, to] of next.positions) {
        const old = previous.positions.get(widget), from = visual.positions.get(widget);
        if (!old || !from) {
          animate(widget, [{ translate: "0 6px", opacity: 0 }, { translate: "0 0", opacity: 1 }]);
        } else if (moved(old.x, to.x) || moved(old.y, to.y)) {
          const x = from.x - to.x, y = from.y - to.y;
          active.get(widget)?.cancel();
          if (moved(x, 0) || moved(y, 0) || (from.opacity != null && +from.opacity < 1)) {
            animate(widget, [{ translate: `${x}px ${y}px`, opacity: from.opacity ?? 1 }, { translate: "0 0", opacity: 1 }]);
          }
        }
      }
    });
  }

  function unmountTracking() {
    for (const motion of headlineMotion.values()) cancelAnimationFrame(motion.frame);
    headlineMotion.clear();
    trackingMount = null;
  }

  function updateTrackingCards(context, markup, update) {
    const root = $("cards");
    const layout = JSON.stringify([state.event.id, state.stage.id, state.stage.keys, !!context.factual, App.I18N.getLocale(),
          state.cards.map((card) => [card.picks || card.slots, App.heldCardPicks?.(card)])]);
    const mounted = trackingMount?.layout === layout && state.cards.every((card, c) => card === trackingMount.cards[c]);
    if (!mounted) {
      unmountTracking();
      root.innerHTML = markup();
      trackingMount = { layout, cards: [...state.cards] };
    }
    const paint = () => {
      $("pickemPanel").classList.toggle("mode-comparing", comparesPeriod(context));
      state.cards.forEach((card, c) => {
        const el = root.children[c], name = el.querySelector(".card-name");
        if (name !== document.activeElement && name.value !== card.name) name.value = card.name;
        update(el, card);
      });
      App.renderTrend?.(context);
    };
    if (mounted) updateTrackingHeaders(paint);
    else paint();
  }

  function trackingStatsHTML(c, swiss = false) {
    const clinchedLabel = esc(t("clinched.label"));
    return `<div class="bigstat lead tracking-headline"><div class="tracking-forecast">
        <div class="tracking-number"><b class="num tracking-value"></b><b class="busted-badge" hidden>${t("busted.badge")}</b><b class="clinched-badge" role="img" aria-label="${clinchedLabel}" title="${clinchedLabel}" hidden>✓</b><span class="tracking-metric"></span></div>
        <div class="tracking-change" hidden><span class="tracking-delta" hidden></span><span class="tracking-updating" hidden></span></div></div>
        ${swiss ? `<div class="tracking-shortcut"><div><button type="button" class="btn small hypothesis-trigger" aria-expanded="false"
          aria-controls="ticketHypothesis-${c}" hidden></button></div></div>` : ""}</div>
      <div class="trend" data-card="${c}" hidden></div>
      <div class="tracking-extra" style="display:contents"></div><div class="tracking-progress" style="display:contents"></div>`;
  }

  const trackingPointLabel = (context) => context.live ? t("tracking.live") : App.timelinePointLabel(context.endRound);
  const comparesPeriod = (context) => !context.factual && !context.live && context.baseRound != null;
  function updateTrackingStats(el, context, { metric, destination, baseline, busted, clinched, extra, progress }) {
    const lead = el.querySelector(".tracking-headline"), valid = metric != null;
    lead.hidden = !valid;
    lead.classList.toggle("busted", !!busted);
    const value = lead.querySelector(".tracking-value"), badge = lead.querySelector(".busted-badge");
    value.hidden = !!(busted || clinched);
    badge.hidden = !busted;
    lead.querySelector(".clinched-badge").hidden = !clinched;
    if (busted) setAttr(badge, "title", destination == null ? t("tracking.updating") : t("busted.title", { chance: pct(destination) }));
    const animationKey = JSON.stringify([context.identity, state.many.view, state.target]);
    updateTrackingValue(value, valid ? destination : null, animationKey);
    const point = trackingPointLabel(context);
    const comparing = comparesPeriod(context);
    const endpoints = comparing ? t("tracking.range", { from: App.timelinePointLabel(context.baseRound), to: point }) : point;
    setText(lead.querySelector(".tracking-metric"), valid ? metric(endpoints) : "");
    const diff = valid && comparing && destination != null && baseline != null ? (destination - baseline) * 100 : null;
    const magnitude = diff == null ? 0 : Math.round(Math.abs(diff) * 10) / 10;
    const change = lead.querySelector(".tracking-change"), delta = change.querySelector(".tracking-delta"), pending = change.querySelector(".tracking-updating");
    delta.hidden = diff == null;
    pending.hidden = !valid || (destination != null && (!comparing || baseline != null));
    change.hidden = delta.hidden && pending.hidden;
    setText(delta, delta.hidden ? "" : t("tracking.delta", { value: `${magnitude ? (diff < 0 ? "−" : "+") : ""}${fmtNum(magnitude, 1)}` }));
    setText(pending, pending.hidden ? "" : t("tracking.updating"));
    updateStatsFragment(el.querySelector(".tracking-extra"), extra);
    updateStatsFragment(el.querySelector(".tracking-progress"), progress);
  }

  function updateTrackingValue(el, to, key) {
    const previous = headlineMotion.get(el), reduced = App.reducedMotion();
    if (previous?.key === key && previous.to === to && (!reduced || previous.frame == null)) return;
    if (previous?.frame != null) cancelAnimationFrame(previous.frame);
    const from = previous?.current;
    const motion = { key, to, current: to, frame: null };
    headlineMotion.set(el, motion);
    if (to == null || from == null || pct(from) === pct(to) || reduced) {
      setText(el, to == null ? "—" : pct(to));
      return;
    }
    motion.current = from;
    const start = performance.now(), duration = App.durationFor((to - from) * 400);
    const step = (now) => {
      if (!el.isConnected || headlineMotion.get(el) !== motion) return;
      const time = App.reducedMotion() ? 1 : Math.min(1, (now - start) / duration);
      motion.current = from + (to - from) * (1 - (1 - time) ** 4);
      setText(el, pct(motion.current));
      motion.frame = time < 1 ? requestAnimationFrame(step) : null;
    };
    motion.frame = requestAnimationFrame(step);
  }

  function updateTrackingTile(tile, decision, context, chance, chanceLabel) {
    const status = decision?.status ?? "open", round = decision?.round;
    const marker = tile.querySelector(".tracking-decision"), decided = status !== "open" && round != null;
    const swiss = state.stage.type === "swiss", hit = status === "correct";
    const symbol = !decided ? "" : hit ? "✓" : "✗";
    const roundLabel = !decided ? "" : swiss
      ? t("tracking.roundShort", { n: round }) : t(["round.qfs", "round.sfs", "round.final"][round - 1]);
    const spokenRound = decided && swiss ? t("round.n", { n: round }) : roundLabel;
    const decisionLabel = decided ? t(hit ? "tracking.decidedHit" : "tracking.decidedMiss", { round: spokenRound }) : "";
    const inPeriod = decided && comparesPeriod(context) && round > context.baseRound && round <= context.endRound;
    marker.hidden = !decided;
    marker.classList.toggle("correct", decided && hit);
    marker.classList.toggle("wrong", decided && !hit);
    if (swiss) {
      setText(marker.querySelector(".tracking-result"), symbol);
      setText(marker.querySelector(".tracking-round"), roundLabel);
    } else setText(marker, decided ? `${symbol} ${roundLabel}` : "");
    setAttr(marker, "title", decisionLabel);
    tile.classList.toggle("pick-correct", decided && hit);
    tile.classList.toggle("pick-wrong", decided && !hit);
    tile.classList.toggle("tracking-in-period", inPeriod);
    const name = state.teams[+tile.dataset.team].name;
    const rated = !context.factual;
    const fill = pickHeat(rated && !decided ? chance : null, swiss ? +tile.dataset.slot : null).toFixed(2);
    if (tile.style.getPropertyValue("--v") !== fill) tile.style.setProperty("--v", fill);
    const oddsLabel = !rated ? "" : chance == null ? t("tracking.updating") : chanceLabel(chance);
    const showOdds = !swiss || !decided;
    const label = [name, decisionLabel, showOdds ? oddsLabel : ""].filter(Boolean).join(" · ");
    setAttr(tile, "aria-label", label);
    setAttr(tile, "title", label);
    const prob = tile.querySelector(".tprob");
    if (swiss) prob.hidden = !showOdds;
    setText(prob, !showOdds || !rated ? "" : chance == null ? "—" : pct(chance, 0));
  }

  /** Caches expensive per-simulation computations until the next simulation run replaces `data`. */
  const memo = (data, key, fn) => {
    if (!data.cache.has(key)) data.cache.set(key, fn());
    return data.cache.get(key);
  };
  const slotsKey = (slots) => slots.map((s) => s.join(".")).join("/");

  /** Scenario score for one card: correct picks in the bracket currently shown on the Scenario page. */
  function scenarioScore(card) {
    const finish = state.single.result?.finish;
    if (!finish) return "–";
    const picks = S.flattenCard(card.slots).filter(([t]) => t >= 0);
    return `${S.hitsFor(finish, picks)}/${picks.length}`;
  }

  function swissForecast(card, sweep, run = runForView(sweep)) {
    if (!run) return null;
    const dist = memo(sweep, `dist:${state.many.view}:${slotsKey(card.slots)}`, () => S.hitDistribution(run.codes, N, run.count, S.flattenCard(card.slots)));
    return { ...S.cardStats(dist, run.count, state.target), shares: dist.map((d) => d / run.count) };
  }

  function swissProgressHTML(prog) {
    const reached = prog.correct >= state.target;
    return `<div class="bigstat real ${reached ? "reached" : ""}"><span class="progress-line">${t("progress.line", { right: `<b class="pl-right">${prog.correct}</b>`, wrong: `<b class="pl-wrong">${prog.wrong}</b>`, open: `<b class="pl-open">${prog.open}</b>` })}</span><span>${t(reached ? "progress.reached" : "progress.soFar")}</span></div>`;
  }

  function swissIncompleteHTML(card, placed, probabilities) {
    let extra = "";
    if (probabilities && placed) {
      const sofar = card.slots.reduce((sum, teams, slot) => sum + teams.reduce((acc, tm) => acc + (tm >= 0 ? probabilities[tm][slot] : 0), 0), 0);
      extra = " " + t("picks.expectedSoFar", { x: fmtNum(sofar) });
    }
    return `<p class="warn">${t(App.modelReady() ? "picks.placeMore" : "picks.placeMoreManual", { n: 10 - placed })}${extra}</p>`;
  }

  const swissAverageHTML = (forecast) => `<div class="bigstat"><b class="num">${forecast ? fmtNum(forecast.expected) : "—"}</b><span>${t("picks.avgRight")}</span></div>`;
  function swissDistributionHTML(forecast) {
    const shares = forecast?.shares ?? Array(S.TOTAL_PICKS + 1).fill(0), max = Math.max(...shares) || 1;
    return `<div class="minihist"><div class="hist" role="img" aria-label="${t(forecast ? "picks.distLabel" : "tracking.updating")}">${shares.map((sh, k) =>
        `<div class="${k >= state.target ? "ok" : ""}" title="${forecast ? t("picks.distBar", { n: k, chance: pct(sh) }) : t("tracking.updating")}"><i style="height:${(100 * sh / max).toFixed(1)}%"></i></div>`).join("")}</div>
        <div class="histlabels">${shares.map((_, k) => `<span>${k}</span>`).join("")}</div></div>`;
  }

  function updateSwissCard(el, card, context, probabilities) {
    const decisions = S.pickDecisions(card, context.destination);
    const prog = { correct: 0, wrong: 0, open: 0 };
    el.querySelectorAll(".tile").forEach((tile) => {
      const { team, slot, pos } = tile.dataset;
      const decision = decisions[slot][pos];
      prog[decision.status]++;
      const chance = probabilities?.[team][slot];
      updateTrackingTile(tile, decision, context, chance, (p) => pct(p, 1));
    });
    const valid = S.isCardValid(card.slots), placed = prog.correct + prog.wrong + prog.open;
    const rated = App.modelReady();
    const forecast = valid && rated ? swissForecast(card, context.destinationRun) : null;
    const baseline = valid && comparesPeriod(context) ? swissForecast(card, context.baselineRun) : null;
    updateTrackingStats(el, context, {
      metric: valid && rated ? (at) => t("picks.chanceOf", { n: state.target, at }) : null,
      destination: forecast?.pAtLeast, baseline: baseline?.pAtLeast,
      busted: rated && valid && context.destination.size > 0 && S.isCardBusted(prog, state.target),
      clinched: rated && valid && prog.correct >= state.target,
      extra: !valid ? swissIncompleteHTML(card, placed, probabilities) : rated ? swissAverageHTML(forecast) + swissDistributionHTML(forecast) : "",
      progress: context.destination.size ? swissProgressHTML(prog) : "",
    });
    App.hypothesis?.updateTicket(el, card, forecast?.pAtLeast);
  }

  function cardStatsHTML(c) {
    const rated = App.modelReady();
    const card = state.cards[c], data = rated ? viewData() : null, all = state.many.data;
    const placed = card.slots.flat().filter((t) => t >= 0).length;
    let scen = "", busted = false;
    if (activeResults().size) {
      const { wins, losses } = App.realRecords();
      const prog = S.cardProgress(card.slots, wins, losses);
      busted = placed === 10 && S.isCardBusted(prog, state.target);
      scen = swissProgressHTML(prog);
    }
    if (!S.isCardValid(card.slots)) return swissIncompleteHTML(card, placed, data && placed ? slotProbs() : null) + scen;
    if (!rated) return scen;
    if (!data) return `<p class="muted">${t("common.waiting")}</p>${scen}`;
    const forecast = swissForecast(card, all, data), { pAtLeast } = forecast;
    const chanceText = t("picks.chanceOf", { n: state.target, at: atPointText() });
    const lead = busted
      ? `<div class="bigstat lead busted"><b class="busted-badge" title="${t("busted.title", { chance: pct(pAtLeast) })}">${t("busted.badge")}</b><span>${chanceText}</span></div>`
      : `<div class="bigstat lead"><b class="num countup" data-card="${c}" data-to="${pAtLeast}">${pct(pAtLeast)}</b><span>${chanceText}</span></div>`;
    return `${lead}
      <div class="trend" data-card="${c}" aria-label="${t("trend.label")}"></div>
      ${swissAverageHTML(forecast)}${scen}${swissDistributionHTML(forecast)}`;
  }

  /** "at picks lock", "after R2", "final result": where the headline chance is measured. */
  function atPointText() {
    const vp = App.viewingPoint(), last = state.stage.type === "playoffs" ? 3 : 5;
    return vp === 0 ? t("picks.atLock") : vp === last ? t("picks.atFinal") : App.timelinePointLabel(vp).replace(/^./, (x) => x.toLowerCase());
  }

  // ------------------------------------------------------------ cards across VRS weights

  /** Per-card stats at every SWEEP weight plus the pooled average, scored on identical brackets. */
  function sweepStats(d = state.many.data) {
    const t = state.target, byP = state.sweepMetric === "p";
    const cards = state.cards.map((card, i) => ({ card, i })).filter(({ card }) => S.isCardValid(card.slots));
    const cols = [...d.runs.map((run, k) => ({ view: k, run })), { view: "avg", run: d.pooled }];
    return {
      cards,
      cols: cols.map(({ view, run }) => {
        const hits = cards.map(({ card }) => memo(d, `hits:${view}:${slotsKey(card.slots)}`,
          () => S.bracketHits(run.codes, N, run.count, S.flattenCard(card.slots))));
        const values = hits.map((h) => {
          let atLeast = 0, sum = 0;
          for (let s = 0; s < h.length; s++) { sum += h[s]; if (h[s] >= t) atLeast++; }
          return byP ? atLeast / h.length : sum / h.length;
        });
        const order = values.map((_, k) => k).sort((a, b) => values[b] - values[a]);
        let leader = null;
        if (cards.length > 1) {
          const lead = S.pairedLead(hits[order[0]], hits[order[1]], byP ? t : null);
          leader = { k: order[0], margin: lead.diff, tied: lead.diff < 2 * lead.se };
        }
        return { view, values, leader };
      }),
    };
  }

  function sweepSummary(stats) {
    if (stats.cards.length < 2) return "";
    const leaders = stats.cols.slice(0, SWEEP.length).map((c) => (c.leader.tied ? -1 : c.leader.k));
    const name = (k) => esc(stats.cards[k].card.name);
    if (leaders.every((k) => k === leaders[0] && k >= 0)) return t("sweep.leadsEverywhere", { card: `<b>${name(leaders[0])}</b>` });
    if (leaders.every((k) => k < 0)) return t("sweep.noLeader");
    const runs = [];
    leaders.forEach((k, i) => {
      const last = runs[runs.length - 1];
      if (last && last.k === k) last.to = i; else runs.push({ k, from: i, to: i });
    });
    const span = (r) => (r.from === r.to ? `${SWEEP[r.from] * 100}%` : `${SWEEP[r.from] * 100}–${SWEEP[r.to] * 100}%`);
    return t("sweep.depends", { parts: runs.map((r) => r.k < 0 ? t("sweep.tooClose", { span: span(r) }) : t("sweep.leadsAt", { card: `<b>${name(r.k)}</b>`, span: span(r) })).join(", ") });
  }

  function renderSweep(tracking = App.modelReady() && App.cardModeNow() === "tracking" ? App.trackingContext() : null) {
    const box = $("sweepBody");
    if (!box) return;
    App.renderBacktest();
    if (!App.modelReady()) { syncHTML(box, ""); syncHTML($("sweepVerdict"), ""); return; }
    const playoffs = state.stage.type === "playoffs";
    document.querySelectorAll("#sweepMetric button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.metric === state.sweepMetric));
      b.textContent = b.dataset.metric === "p" ? t(playoffs ? "sweep.metricAll" : "sweep.metricP") : t("sweep.metricE");
    });
    const verdict = (html) => syncHTML($("sweepVerdict"), html);
    const data = tracking ? tracking.destinationRun : state.many.data;
    if (!data || (data.type === "playoffs") !== playoffs) { syncHTML(box, `<p class="muted">${t(tracking ? "tracking.updating" : "common.waiting")}</p>`); verdict(""); return; }
    const stats = playoffs ? App.playoffSweepStats(data) : sweepStats(data);
    if (!stats.cards.length) { syncHTML(box, `<p class="muted">${t("sweep.completeOne")}</p>`); verdict(t("sweep.completeShort")); return; }
    verdict(stats.cards.length > 1 ? sweepSummary(stats)
      : (() => { const v = stats.cols.slice(0, SWEEP.length).map((c) => c.values[0]); const lo = Math.min(...v), hi = Math.max(...v);
        return th("sweep.range", { card: stats.cards[0].card.name, range: state.sweepMetric === "p" ? pct(lo, 0) + "–" + pct(hi, 0) : fmtNum(lo) + "–" + fmtNum(hi) }); })());
    const byP = state.sweepMetric === "p";
    const fmt = (v) => (byP ? pct(v) : fmtNum(v));
    const color = (k) => CARD_COLORS[stats.cards[k].i % CARD_COLORS.length];

    // Line chart over the five weights
    const W = 560, H = 210, L = 46, R = 34, T = 14, B = 34, pw = W - L - R, ph = H - T - B;
    const pts = stats.cols.slice(0, SWEEP.length);
    const all = pts.flatMap((c) => c.values);
    let lo = Math.min(...all), hi = Math.max(...all);
    const pad = Math.max(byP ? 0.01 : 0.05, (hi - lo) * 0.15);
    lo = Math.max(0, lo - pad); hi = hi + pad;
    const x = (w) => L + w * pw, y = (v) => T + ph * (1 - (v - lo) / (hi - lo));
    const ticks = Array.from({ length: 5 }, (_, i) => lo + (hi - lo) * i / 4);
    const grid = ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="gl"/>
      <text x="${L - 6}" y="${(y(v) + 3.5).toFixed(1)}" class="yl">${byP ? fmtNum(v * 100, hi - lo < 0.06 ? 1 : 0) + "%" : fmtNum(v)}</text>`).join("");
    const xl = SWEEP.map((w) => `<text x="${x(w)}" y="${H - 14}" class="xl">${w === 0 || w === 1 ? weightLabel(w) : w * 100 + "%"}</text>`).join("");
    const slider = state.settings.vrsWeight;
    const marker = `<line x1="${x(slider)}" x2="${x(slider)}" y1="${T}" y2="${T + ph}" class="mk"/><text x="${x(slider)}" y="${H - 2}" class="mkl">${t("sweep.slider")}</text>`;
    const lines = stats.cards.map((c, k) => {
      const path = SWEEP.map((w, j) => `${x(w).toFixed(1)},${y(pts[j].values[k]).toFixed(1)}`).join(" ");
      const dots = SWEEP.map((w, j) => `<circle cx="${x(w).toFixed(1)}" cy="${y(pts[j].values[k]).toFixed(1)}" r="4" style="fill:${color(k)}">
        <title>${th("sweep.dot", { card: c.card.name, weight: weightLabel(w), value: fmt(pts[j].values[k]) })}</title></circle>`).join("");
      return `<polyline points="${path}" style="stroke:${color(k)}"/>${dots}`;
    }).join("");
    const chartWhat = byP ? (playoffs ? t("sweep.chartAll") : t("sweep.chartP", { n: state.target })) : t("sweep.chartE");
    const svg = `<svg class="sweepchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t("sweep.chartLabel", { what: chartWhat })}">
      ${grid}${xl}${marker}${lines}</svg>`;

    // Table: one row per card, one column per weight plus the pooled average
    const head = stats.cols.map((c) => `<th><button data-view="${c.view}" aria-pressed="${String(c.view) === String(state.many.view)}"
      title="${t("sweep.colTitle", { view: c.view === "avg" ? t("sweep.avgView") : weightLabel(SWEEP[c.view]) })}">
      ${c.view === "avg" ? t("sweep.avg") : SWEEP[c.view] * 100 + "%"}</button></th>`).join("");
    const rows = stats.cards.map((c, k) => `<tr><th scope="row"><i class="swatch-dot" style="background:${color(k)}"></i>${esc(c.card.name)}</th>${stats.cols.map((col) => {
      const lead = col.leader && col.leader.k === k;
      const sel = String(col.view) === String(state.many.view) ? "sel" : "";
      return `<td class="num ${sel} ${lead ? (col.leader.tied ? "lead tied" : "lead") : ""}">${fmt(col.values[k])}</td>`;
    }).join("")}</tr>`).join("");
    const leadRow = stats.cards.length > 1 ? `<tr class="leadrow"><th scope="row">${t("sweep.leader")}</th>${stats.cols.map((col) => col.leader.tied
      ? `<td class="${String(col.view) === String(state.many.view) ? "sel" : ""}" title="${t("sweep.tieTitle", { gap: byP ? t("sweep.pts", { x: fmtNum(col.leader.margin * 100, 2) }) : fmtNum(col.leader.margin, 3) })}">${t("sweep.tie")}</td>`
      : `<td class="${String(col.view) === String(state.many.view) ? "sel" : ""}"><i class="swatch-dot" style="background:${color(col.leader.k)}"></i>${byP ? "+" + fmtNum(col.leader.margin * 100, 1) : "+" + fmtNum(col.leader.margin)}</td>`).join("")}</tr>` : "";
    const focusView = box.contains(document.activeElement) ? document.activeElement.dataset.view : null;
    syncHTML(box, `${svg}<div class="sweepside"><table class="data sweeptable"><thead><tr><th class="left">${t("sweep.weightCol")}</th>${head}</tr></thead>
      <tbody>${rows}${leadRow}</tbody></table><p class="sweepsum">${sweepSummary(stats)}</p></div>`);
    if (focusView != null && !box.contains(document.activeElement)) box.querySelector(`[data-view="${focusView}"]`)?.focus({ preventScroll: true });
  }


  /** Applies a drop. Returns true when the cards changed. */
  function applyDrop(src, target) {
    if (!src || !target) return false;
    if (target.type === "pool") {
      if (src.type !== "slot") return false;
      state.cards[src.card].slots[src.slot][src.pos] = -1;
      return true;
    }
    const slots = state.cards[target.card].slots;
    let { slot, pos } = target;
    if (target.type === "zone") {
      pos = slots[slot].indexOf(-1);
      if (pos < 0) return false;                       // zone is full: drop on a specific team to replace it
    }
    const team = src.team, occupant = slots[slot][pos];
    if (src.type === "slot" && src.card === target.card) {   // move / swap inside one card
      slots[src.slot][src.pos] = occupant;
      slots[slot][pos] = team;
      return true;
    }
    // From the pool or another card (copy). If the team is already on this card, it moves here.
    slots.forEach((arr, s) => arr.forEach((t, p) => { if (t === team) arr[p] = occupant; }));
    slots[slot][pos] = team;
    return true;
  }

  function sortCard(card) { card.slots = S.sortSwissSlots(card.slots, state.teams); }

  function commit(changed, swissCard = null) {
    if (!changed) return;
    if (swissCard) sortCard(swissCard);
    else if (state.stage.type === "swiss") state.cards.forEach(sortCard);
    save(); renderPickem(); App.renderScenario();
  }

  const slotDataSelector = ({ card, slot, pos }) => `[data-card="${card}"][data-slot="${slot}"][data-pos="${pos}"]`;
  const slotSelector = (target) => `.slot${slotDataSelector(target)}`;
  const tileLogo = (tile) => tile?.querySelector(".tlogo > .logo:not([hidden]), .tlogo > .mono.show");

  function cancelPlacement() {
    clearPlacement?.();
    clearPlacement = null;
    for (const animation of reorderAnimations) animation.cancel();
    reorderAnimations.clear();
  }

  function captureReorder(card) {
    if (card == null || App.reducedMotion()) return null;
    const selector = `.tile[data-card="${card}"]`;
    return { selector, positions: new Map([...$("cards").querySelectorAll(selector)].map((tile) => [tile.dataset.team, tile.getBoundingClientRect()])) };
  }

  function animateReorder(before, skip) {
    if (!before) return;
    for (const tile of $("cards").querySelectorAll(before.selector)) {
      if (+tile.dataset.team === skip || !tile.animate) continue;
      const from = before.positions.get(tile.dataset.team);
      if (!from) continue;
      const to = tile.getBoundingClientRect();
      const x = from.left - to.left, y = from.top - to.top;
      if (Math.abs(x) + Math.abs(y) < 2) continue;
      const animation = tile.animate([{ translate: `${x}px ${y}px` }, { translate: "0 0" }],
        { duration: 230, easing: "cubic-bezier(.16, 1, .3, 1)" });
      reorderAnimations.add(animation);
      animation.onfinish = () => reorderAnimations.delete(animation);
    }
  }

  function showPlacement(src, target, origin, fromDrag) {
    const slot = $("cards").querySelector(slotSelector(target));
    const tile = slot?.querySelector(`.tile[data-team="${src.team}"]`);
    const logo = tileLogo(tile);
    if (!logo) return;
    let flight, animation, timeout;
    const settle = () => {
      flight?.remove();
      tile.classList.remove("placement-in-flight");
      slot.classList.add("placement-confirmed");
      timeout = setTimeout(cancelPlacement, 180);
    };
    clearPlacement = () => {
      clearTimeout(timeout);
      animation?.cancel();
      flight?.remove();
      tile.classList.remove("placement-in-flight");
      slot.classList.remove("placement-confirmed");
    };
    const dest = logo.getBoundingClientRect();
    const visible = (r) => r.width && r.height && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
    if (App.reducedMotion() || !origin || !logo.animate || !visible(origin) || !visible(dest)) { settle(); return; }
    const dx = origin.left + (origin.width - dest.width) / 2 - dest.left;
    const dy = origin.top + (origin.height - dest.height) / 2 - dest.top;
    const distance = Math.hypot(dx, dy);
    if (distance > Math.min(500, innerWidth * .75) || distance < 3) { settle(); return; }
    const travel = fromDrag ? Math.min(1, 32 / distance) : 1;
    flight = document.createElement("span");
    flight.className = "pick-logo-flight";
    flight.setAttribute("aria-hidden", "true");
    Object.assign(flight.style, { left: `${dest.left}px`, top: `${dest.top}px`, width: `${dest.width}px`, height: `${dest.height}px` });
    flight.append(logo.cloneNode(true));
    document.body.append(flight);
    tile.classList.add("placement-in-flight");
    animation = flight.animate([
      { transform: `translate(${dx * travel}px, ${dy * travel}px) scale(1.08)` },
      { transform: "none" },
    ], { duration: fromDrag ? 150 : 250, easing: "cubic-bezier(.16, 1, .3, 1)" });
    animation.onfinish = settle;
  }

  function placePick(src, target, origin, fromDrag = false, keyboard = false) {
    if (!target) return false;
    const card = state.cards[target.card], row = card?.slots[target.slot];
    const oldPos = row?.indexOf(src.team) ?? -1;
    const before = captureReorder(target.card ?? src.card);
    if (!applyDrop(src, target)) return false;
    if (card) sortCard(card);
    const pos = card?.slots[target.slot].indexOf(src.team) ?? -1;
    if (keyboard && pos >= 0) focusKey = `${target.card}:${target.slot}:${pos}`;
    commit(true);
    const moved = pos >= 0 && pos !== oldPos;
    animateReorder(before, moved ? src.team : null);
    if (moved) showPlacement(src, { ...target, pos }, origin, fromDrag);
    return true;
  }

  function targetFromElement(el) {
    const slotEl = el?.closest?.(".slot");
    if (slotEl) return { type: "slot", card: +slotEl.dataset.card, slot: +slotEl.dataset.slot, pos: +slotEl.dataset.pos, el: slotEl };
    const zoneEl = el?.closest?.(".zone");
    if (zoneEl) return { type: "zone", card: +zoneEl.dataset.card, slot: +zoneEl.dataset.slot, el: zoneEl };
    const poolEl = el?.closest?.("#pool");
    if (poolEl) return { type: "pool", el: poolEl };
    return null;
  }

  function sourceFromTile(tile) {
    const team = +tile.dataset.team;
    return tile.dataset.card === undefined ? { type: "pool", team }
      : { type: "slot", team, card: +tile.dataset.card, slot: +tile.dataset.slot, pos: +tile.dataset.pos };
  }

  function endDrag() {
    drag.ghost?.remove();
    drag.tile?.classList.remove("dragging");
    drag.over?.classList.remove("over");
    document.body.classList.remove("is-dragging");
    Object.assign(drag, { src: null, tile: null, active: false, ghost: null, over: null, pointerId: null });
  }

  let editModeExit;
  const editModeMotion = new Set();

  async function togglePickEditing() {
    if (editModeExit) return;
    editModeMotion.forEach((animation) => animation.cancel());
    const stage = state.stage, mode = App.cardModeNow(), panel = $("pickemPanel");
    const toggle = () => {
      state.editing[stage.id] = !App.isEditing();
      renderPickem();
    };
    if (!panel.animate || App.reducedMotion()) { toggle(); return; }

    const tools = [$("pool"), $("compactCardSwitcher"), $("pickConsensus")];
    const visible = (el) => el.getClientRects().length > 0;
    const outgoing = tools.find(visible);
    let exit;
    if (outgoing) {
      exit = outgoing.animate([{ opacity: 1 }, { opacity: 0, translate: "0 5px" }],
        { duration: 130, easing: "ease-in", fill: "forwards" });
      editModeExit = exit;
      const finished = await exit.finished.then(() => true, () => false);
      editModeExit = null;
      if (!finished || state.stage !== stage || App.cardModeNow() !== mode || !visible(panel)) { exit.cancel(); return; }
    }

    const height = panel.getBoundingClientRect().height;
    const moving = [$("cards"), $("probabilityHistory"), $("sweep")].filter(visible)
      .map((el) => [el, el.getBoundingClientRect()]);
    toggle();
    exit?.cancel();
    const timing = { duration: 300, easing: "cubic-bezier(.16, 1, .3, 1)" };
    const play = (el, frames, options = timing) => {
      const animation = el.animate(frames, options);
      editModeMotion.add(animation);
      animation.finished.then(() => {
        editModeMotion.delete(animation);
        if (el === $("pickConsensus")) App.positionConsensusGlass?.(false);
      }, () => editModeMotion.delete(animation));
    };
    const nextHeight = panel.getBoundingClientRect().height;
    if (Math.abs(height - nextHeight) > 1) play(panel, [{ height: `${height}px` }, { height: `${nextHeight}px` }]);
    for (const [el, from] of moving) {
      if (!visible(el)) continue;
      const to = el.getBoundingClientRect(), x = from.left - to.left, y = from.top - to.top;
      if (Math.abs(x) + Math.abs(y) > 1) play(el, [{ translate: `${x}px ${y}px` }, { translate: "0 0" }]);
    }
    for (const el of tools.filter(visible)) {
      play(el, [{ opacity: 0, translate: "0 8px" }, { opacity: 1, translate: "0 0" }], { ...timing, delay: 35, fill: "backwards" });
    }
  }

  function bindPickem() {
    $("jumpToConsensus").addEventListener("click", () => {
      $("pickConsensusTitle").focus({ preventScroll: true });
      $("pickConsensus").scrollIntoView({ block: "start" });
    });
    $("pickConsensusCategories").addEventListener("click", (e) => {
      const button = e.target.closest("button[data-category]");
      if (!button) return;
      consensusCategory = Number(button.dataset.category);
      renderConsensus(App.cardModeNow(), true);
    });
    const root = $("pickemPanel");
    const switcher = document.createElement("label");
    switcher.id = "compactCardSwitcher";
    switcher.className = "field compact-card-switcher";
    switcher.hidden = true;
    switcher.innerHTML = '<span></span><select id="compactActiveCard"></select>';
    root.querySelector(".pickem-grid").before(switcher);
    $("compactActiveCard").addEventListener("change", (e) => {
      if (!compactPickBuilder() || App.cardModeNow() === "tracking") return;
      setActiveCard(+e.target.value);
      renderPickem();
    });
    const changeLayout = () => {
      if (drag.src) endDrag();
      selected = null;
      if (App.simulatable(state.stage)) renderPickem();
      else closeCompactPicker(false);
    };
    if (compactQuery?.addEventListener) compactQuery.addEventListener("change", changeLayout);
    else compactQuery?.addListener(changeLayout);
    window.addEventListener("hashchange", () => closeCompactPicker(false));
    const header = document.querySelector(".topbar");
    if (header) {
      const alignPool = () => root.style.setProperty("--pickem-header-height", `${header.offsetHeight}px`);
      alignPool();
      if (window.ResizeObserver) new ResizeObserver(alignPool).observe(header);
      else window.addEventListener("resize", alignPool);
    }

    root.addEventListener("pointerdown", (e) => {
      if (compactWidth() || (e.pointerType === "mouse" && e.button !== 0)) return;
      const tile = e.target.closest(".tile");
      if (!tile || e.target.closest(".remove") || root.classList.contains("mode-tracking")) return;
      Object.assign(drag, { src: sourceFromTile(tile), tile, startX: e.clientX, startY: e.clientY, pointerId: e.pointerId, active: false });
    });

    document.addEventListener("pointermove", (e) => {
      if (!drag.src || e.pointerId !== drag.pointerId) return;
      if (!drag.active) {
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 6) return;
        drag.active = true;
        selected = null;
        drag.tile.classList.add("dragging");
        drag.ghost = drag.tile.cloneNode(true);
        drag.ghost.classList.add("ghost");
        drag.ghost.style.inlineSize = `${drag.tile.offsetWidth}px`;
        drag.ghost.removeAttribute("tabindex");
        document.body.appendChild(drag.ghost);
        document.body.classList.add("is-dragging");
      }
      e.preventDefault();
      drag.ghost.style.left = e.clientX + "px";
      drag.ghost.style.top = e.clientY + "px";
      if (e.clientY < 70) window.scrollBy(0, -14); else if (e.clientY > innerHeight - 70) window.scrollBy(0, 14);
      const target = targetFromElement(document.elementFromPoint(e.clientX, e.clientY));
      const el = target?.el ?? null;
      if (el !== drag.over) { drag.over?.classList.remove("over"); el?.classList.add("over"); drag.over = el; }
    });

    const finish = (e) => {
      if (!drag.src || e.pointerId !== drag.pointerId) return;
      if (drag.active) {
        const target = e.type === "pointerup" ? targetFromElement(document.elementFromPoint(e.clientX, e.clientY)) : null;
        const { src, ghost } = drag;
        if (target && ghost) {
          ghost.style.left = `${e.clientX}px`;
          ghost.style.top = `${e.clientY}px`;
          if (target.card != null) setActiveCard(target.card);
        }
        const origin = target && !App.reducedMotion() ? tileLogo(ghost)?.getBoundingClientRect() : null;
        endDrag();
        drag.justDragged = true;
        setTimeout(() => (drag.justDragged = false), 60);
        placePick(src, target, origin, true);
      } else {
        drag.src = null; drag.tile = null;
      }
    };
    document.addEventListener("pointerup", finish);
    document.addEventListener("pointercancel", finish);
    window.addEventListener("scroll", cancelPlacement, { passive: true, capture: true });
    window.addEventListener("resize", cancelPlacement);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { if (drag.active) endDrag(); if (selected) { selected = null; renderPickem(); } }
    });

    // Click-to-place (also what keyboard activation uses)
    root.addEventListener("click", async (e) => {
      if (drag.justDragged || root.classList.contains("mode-tracking")) return;
      const slotButton = e.target.closest(".compact-pick-slot");
      if (slotButton) {
        if (compactWidth() && App.cardModeNow() !== "tracking") openCompactPicker(slotButton);
        return;
      }
      const keyboard = e.detail === 0;
      const removeBtn = e.target.closest(".remove");
      if (removeBtn) {
        const t = removeBtn.closest(".tile");
        const before = captureReorder(+t.dataset.card);
        state.cards[+t.dataset.card].slots[+t.dataset.slot][+t.dataset.pos] = -1;
        selected = null; commit(true); animateReorder(before); return;
      }
      const act = e.target.closest("button[data-act]");
      if (act) { await runCardAction(act); return; }
      if (compactPickBuilder()) return;

      const tile = e.target.closest(".tile");
      const target = targetFromElement(e.target);
      if (!selected) {
        if (tile) { selected = sourceFromTile(tile); renderPickem(); }
        return;
      }
      const src = selected;
      if (!target) { selected = null; renderPickem(); return; }
      if (target.type === "pool" && src.type === "pool") {   // switch / toggle selection in the pool
        selected = tile && tile.dataset.team !== String(src.team) ? sourceFromTile(tile) : null;
        renderPickem(); return;
      }
      selected = null;

      if (target.card != null) setActiveCard(target.card);
      const origin = !App.reducedMotion() && tileLogo(root.querySelector(".tile.selected"))?.getBoundingClientRect();
      if (!placePick(src, target, origin, false, keyboard)) renderPickem();
    });

    root.addEventListener("change", (e) => {
      if (!e.target.matches("select.goal")) return;
      state.maxGoal = e.target.value;
      try { localStorage.setItem("major-sim:maxGoal", state.maxGoal); } catch { /* ignore */ }
      document.querySelectorAll("select.goal").forEach((sel) => { sel.value = state.maxGoal; });
    });
    try { state.maxGoal = localStorage.getItem("major-sim:maxGoal") === "exp" ? "exp" : "p"; } catch { /* ignore */ }

    root.addEventListener("pointerdown", (e) => {
      if (compactPickBuilder()) return;
      const card = e.target.closest(".pcard");
      if (card && !root.classList.contains("mode-tracking") && +card.dataset.card !== activeCard()) {
        setActiveCard(+card.dataset.card);
        if (!e.target.closest(".tile, button, select, input")) renderPickem();
      }
    }, true);
    root.addEventListener("keydown", (e) => {
      if (!root.classList.contains("mode-tracking") && (e.key === "Enter" || e.key === " ") && e.target.matches(".tile, .slot")) { e.preventDefault(); e.target.click(); }
    });

    $("poolMetric").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state.poolMetric = +b.dataset.metric; renderPickem();
    });
    for (const id of ["oddsView", "oddsViewLab"]) {
      $(id).addEventListener("change", (e) => setView(e.target.value === "avg" ? "avg" : +e.target.value));
    }
    $("sweep").addEventListener("click", (e) => {
      const v = e.target.closest("button[data-view]");
      if (v) { setView(v.dataset.view === "avg" ? "avg" : +v.dataset.view); return; }
      const mb = e.target.closest("#sweepMetric button");
      if (mb) { state.sweepMetric = mb.dataset.metric; renderSweep(); }
    });
    $("target").addEventListener("change", (e) => {
      state.target = Math.max(1, Math.min(10, Math.round(+e.target.value) || 5)); e.target.value = state.target;
      renderPickem(); save();
    });
    // Renaming: the card title is an input; Enter or leaving it saves, Escape restores.
    $("cards").addEventListener("keydown", (e) => {
      if (!e.target.matches("input.card-name")) return;
      if (e.key === "Enter") e.target.blur();
      if (e.key === "Escape") { e.target.value = state.cards[+e.target.dataset.card].name; e.target.blur(); }
    });
    $("cards").addEventListener("focusout", (e) => {
      if (!e.target.matches("input.card-name") || !deferredRender) return;
      deferredRender = false;
      setTimeout(renderPickem); // after the change event, if any
    });
    $("cards").addEventListener("change", (e) => {
      if (!e.target.matches("input.card-name")) return;
      const card = state.cards[+e.target.dataset.card];
      const name = e.target.value.trim().replace(/\s+/g, " ").slice(0, 24);
      if (!name) { e.target.value = card.name; return; }
      card.name = name;
      save(); renderPickem(); App.renderScenario();
    });
    $("editPicks").addEventListener("click", togglePickEditing);
    $("addCard").addEventListener("click", () => {
      if (state.cards.length >= App.MAX_CARDS) return;
      const used = new Set(state.cards.map((c) => App.cardTag(c)));
      const letter = "ABCDEFGH".split("").find((l) => !used.has(l)) || String(state.cards.length + 1);
      const name = App.defaultCardName(letter);
      state.cards.push(state.stage.type === "playoffs" ? App.emptyPlayoffCard(name)
        : { name, slots: [[-1, -1], new Array(6).fill(-1), [-1, -1]] });
      $("addCard").disabled = state.cards.length >= App.MAX_CARDS;
      if (compactPickBuilder()) setActiveCard(state.cards.length - 1);
      commit(true);
      if (compactPickBuilder()) $("compactActiveCard").focus({ preventScroll: true });
    });
  }

  async function runCardAction(btn) {
    setActiveCard(+btn.closest(".pcard").dataset.card);
    if (state.stage.type === "playoffs") {
      App.playoffCardAction(btn);
      if (compactPickBuilder() && btn.dataset.act === "delete") $("compactActiveCard").focus({ preventScroll: true });
      return;
    }
    const c = +btn.closest(".pcard").dataset.card, card = state.cards[c];
    const act = btn.dataset.act;
    selected = null;
    if (act === "clear") {
      App.clearHeldCardPicks?.(card);
      card.slots = [[-1, -1], new Array(6).fill(-1), [-1, -1]];
      commit(true); return;
    }
    if (act === "delete") {
      state.cards.splice(c, 1);
      $("addCard").disabled = false;
      commit(true);
      if (compactPickBuilder()) $("compactActiveCard").focus({ preventScroll: true });
      return;
    }
    // Maximize only knows what a player knew when picks locked: start-of-stage simulations.
    if (!App.modelReady()) return;
    const stage = state.stage;
    const current = () => App.modelReady() && state.stage === stage && state.cards.includes(card);
    const label0 = btn.textContent;
    btn.disabled = true; btn.textContent = t("common.simulating");
    const data = await App.lockViewData();
    btn.disabled = false; btn.textContent = label0;
    if (!data || !current()) return;
    const best = S.bestExpectedCard(S.slotProbabilities(data.counts, data.count));
    if (act === "max" && state.maxGoal === "exp") card.slots = best;
    else {
      const label = btn.textContent;
      btn.disabled = true; btn.textContent = t("common.optimizing");
      await new Promise((r) => setTimeout(r, 30));
      btn.disabled = false; btn.textContent = label;
      if (!current()) return;
      const extra = S.isCardValid(card.slots) ? [card.slots.map((x) => [...x])] : [];
      card.slots = S.optimizeCard(data.codes, N, data.count, best, state.target, 250000, extra);
    }
    commit(true);
  }

  App.cancelPickPlacement = cancelPlacement;
  Object.assign(App, { trackingTicket: { updateCards: updateTrackingCards, updateHeaders: updateTrackingHeaders, statsHTML: trackingStatsHTML, updateStats: updateTrackingStats, decisionHTML, updateTile: updateTrackingTile, runForView, pointLabel: trackingPointLabel, setText, setAttr }, swissForecast, slotName, cardButtonsHTML, heldPicksHTML, atPointText, activeCard, setActiveCard, compactPickBuilder, renderMode, animateHeadlines, ZONES, drag, slotProbs, tileHTML, ICON_ERASER, ICON_TRASH, maximizeHTML, sourceKey, renderPickem, refreshPickemTracking, memo, slotsKey, scenarioScore, cardStatsHTML, sweepStats, sweepSummary, renderSweep, applyDrop, commit, targetFromElement, sourceFromTile, endDrag, bindPickem, runCardAction });
})();
