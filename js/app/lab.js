/* Simulations & Model page: settings, finish table, insights, sensitivity, ratings, head-to-head, about. */
(() => {
  "use strict";

  const App = window.App;
  const { S, N, $, esc, pct, t, th, fmtNum, signed, SWEEP, MAX_PER_WEIGHT, state, teamChip, teamLogo, save, computeAdjusts, recompute, requestMany, viewData, viewLabel, weightLabel } = App;
  function syncControls() {
    const s = state.settings;
    $("weight").value = $("scenarioWeight").value = Math.round(s.vrsWeight * 100);
    $("vrsScale").value = $("upsets").value = s.vrsScale;
    $("hltvManual").value = s.hltvScaleManual;
    $("gValue").textContent = fmtNum(S.GLICKO_G, 3);
    $("count").value = state.many.count;
    $("seed").value = state.many.seed;
    $("target").value = state.target;
    updateModelLabels();
  }

  function updateModelLabels() {
    const s = state.settings, w = Math.round(s.vrsWeight * 100);
    $("weightReadout").textContent = `${w}% VRS · ${100 - w}% HLTV`;
    $("scenarioWeightReadout").textContent = weightLabel(w / 100);
    document.querySelectorAll("#weightPresets button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.w === w)));
    document.querySelectorAll("#hltvMode button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === s.hltvScaleMode)));
    $("hltvManual").disabled = s.hltvScaleMode !== "manual";
    document.querySelectorAll("#countPresets button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.count === state.many.count)));
    const valveScale = S.DEFAULT_SETTINGS.vrsScale;
    const scaleLabel = t(s.vrsScale === valveScale ? "upsets.valve" : s.vrsScale < valveScale ? "upsets.fewer" : "upsets.more");
    $("upsetsReadout").textContent = `${scaleLabel} · ${fmtNum(s.vrsScale, 0)}`;
    renderUpsetPreview();
    renderMajorLearning();
    if (!App.modelReady()) return;
    const auto = S.calibrateHltvScale(state.teams, s);
    const r = S.vrsHltvCorrelation(state.teams);
    $("hltvNote").textContent = t(s.hltvScaleMode === "auto" ? "hltv.autoNote" : "hltv.manualNote", { auto: fmtNum(auto), r: fmtNum(r) });
  }

  let upsetField, upsetPair, upsetCurve;
  const upsetY = (p, span) => 54 - 36 * (p - 0.5) / span;
  const upsetScaleText = (scale) => scale.toLocaleString(App.I18N.getLocale(), { maximumSignificantDigits: 17 });
  function renderUpsetPreview() {
    const preview = $("upsetPreview"), slider = $("upsets");
    const { model, settings, teams, adjusts } = state;
    if (!App.modelReady() || !model || teams.length < 2) {
      preview.hidden = true;
      slider.removeAttribute("aria-valuetext");
      return;
    }
    // Control sync can run before recompute. Stage loads replace the field and model before syncing.
    if (Object.keys(S.DEFAULT_SETTINGS).some((k) => model.settings[k] !== settings[k]) ||
      adjusts.some((elo, i) => S.eloToNats(elo) !== model.adjustNats[i])) return;

    const field = JSON.stringify([state.event.id, state.stage.id, state.stage.ratingsAsOf,
      teams.map(({ key, vrs, hltv }) => [key, vrs, hltv])]);
    if (field !== upsetField) {
      upsetField = field;
      upsetPair = S.upsetPreviewPair(teams)?.map((key) => teams.findIndex((team) => team.key === key));
    }
    if (!upsetPair) {
      preview.hidden = true;
      slider.removeAttribute("aria-valuetext");
      return;
    }

    const [i, j] = upsetPair, a = teams[i].name, b = teams[j].name;
    const min = +slider.min, max = +slider.max, step = +slider.step;
    const { vrsScale: scale, vrsWeight, hltvScaleMode, hltvScaleManual } = model.settings;
    const valveScale = S.DEFAULT_SETTINGS.vrsScale;
    const key = JSON.stringify([field, vrsWeight, hltvScaleMode, hltvScaleManual, adjusts, min, max, step]);
    const locale = App.I18N.getLocale();
    const x = (value) => 39 + 262 * (value - min) / (max - min);
    if (upsetCurve?.key !== key || upsetCurve.locale !== locale) {
      const samples = upsetCurve?.key === key ? upsetCurve.samples : S.upsetPreviewCurve(teams, model.settings, adjusts, upsetPair, { min, max, step });
      const defaults = samples.find((sample) => sample.scale === valveScale);
      // Center the axis on even odds and keep it fixed throughout a drag.
      const extent = Math.max(...samples.map(({ a }) => Math.abs(a - 0.5)));
      const span = Math.min(0.5, Math.ceil((extent + 0.005) * 20) / 20);
      upsetCurve = { key, locale, samples, defaults, span,
        delta: new Intl.NumberFormat(locale, { maximumFractionDigits: 1, signDisplay: "exceptZero" }) };
      const vx = x(valveScale), y = (p) => upsetY(p, span);
      const low = 0.5 - span, high = 0.5 + span;
      $("upsetChartGuide").textContent = t("upsets.previewChartGuide", { min: pct(low, 0), max: pct(high, 0) });
      $("upsetCurve").innerHTML = [low, 0.5, high].map((p) =>
        `<line class="upset-grid${p === 0.5 ? " upset-even" : ""}" x1="${x(min)}" x2="${x(max)}" y1="${y(p)}" y2="${y(p)}"/>
         <text class="upset-y" x="34" y="${y(p) + 4}">${pct(p, 0)}</text>`).join("") +
        [min, max].map((value) => `<text x="${x(value)}" y="109">${upsetScaleText(value)}</text>`).join("") +
        ["a", "b"].map((side) => `<polyline class="upset-series upset-${side}" points="${samples.map((s) => `${x(s.scale)},${y(s[side])}`).join(" ")}"/>`).join("") +
        `<g class="upset-reference"><line x1="${vx}" x2="${vx}" y1="13" y2="90"/>
          <path d="M ${vx} 4 l 4 4 -4 4 -4 -4 z"/></g>`;
      $("upsetLegend").textContent = t("upsets.previewLegend", { a, b });
      $("upsetSamples").innerHTML = `<thead><tr><th scope="col">${t("upsets.previewScale")}</th>
        <th scope="col">${esc(a)}</th><th scope="col">${esc(b)}</th></tr></thead><tbody>` + samples.map((s) =>
        `<tr><th scope="row">${upsetScaleText(s.scale)}</th><td>${pct(s.a)}</td><td>${pct(s.b)}</td></tr>`).join("") + "</tbody>";
    }
    const p = model.prob[i][j], scaleText = upsetScaleText(scale), overlap = scale === valveScale;
    const below = scale < min, above = scale > max;
    const currentKey = below ? "upsets.previewBelow" : above ? "upsets.previewAbove" : "upsets.previewCurrent";
    const current = t(currentKey, { scale: scaleText, a, b, pa: pct(p), pb: pct(1 - p) });
    if ($("upsetCurrent").textContent !== current) $("upsetCurrent").textContent = current;
    // A native range may snap or clamp the thumb; announce the effective setting instead.
    slider.setAttribute("aria-valuetext", t("upsets.previewScaleValue", { scale: scaleText }));
    const { defaults, delta, span } = upsetCurve;
    const difference = (p - defaults.a) * 100;
    $("upsetDelta").textContent = t("upsets.previewDelta", { a, b, da: delta.format(difference), db: delta.format(-difference) });
    $("upsetDefault").textContent = t("upsets.previewValve", {
      scale: upsetScaleText(valveScale), a, b, pa: pct(defaults.a), pb: pct(defaults.b),
    }) + (overlap ? ` ${t("upsets.previewOverlap")}` : "");
    const cx = x(below ? min : above ? max : scale);
    $("upsetCurrentSymbol").textContent = below ? "←" : above ? "→" : "○";
    const direction = below ? -1 : 1;
    $("upsetMarker").innerHTML = `<g class="upset-current">${below || above
      ? `<path d="M ${cx - direction * 5} 96 h ${direction * 14} m ${-direction * 4} -4 l ${direction * 4} 4 ${-direction * 4} 4"/>`
      : `${overlap ? "" : `<line x1="${cx}" x2="${cx}" y1="18" y2="91"/>`}
        <circle cx="${cx}" cy="96" r="3"/><circle cx="${cx}" cy="${upsetY(p, span)}" r="3"/>
        <circle cx="${cx}" cy="${upsetY(1 - p, span)}" r="3"/>`}</g>`;
    preview.hidden = false;
  }

  const fitSignature = () => JSON.stringify([state.settings.vrsWeight, state.settings.hltvScaleMode, state.settings.hltvScaleManual]);

  function renderMajorLearning() {
    const evidence = state.fitEvidence || [];
    const suggestion = state.upsetsSuggestion?.signature === fitSignature() ? state.upsetsSuggestion : null;
    const count = evidence.reduce((total, source) => total + source.matches.length, 0);
    const stages = evidence.map(({ label }) => App.I18N.pick(label)).join(" · ");
    $("fitUpsets").disabled = !count;
    $("applyUpsets").hidden = suggestion?.scale == null;
    $("undoUpsets").hidden = state.stageUpsets == null;
    $("fitStatus").textContent = suggestion
      ? suggestion.scale == null ? t("learn.fitUnavailable") : t("learn.suggestion", { scale: suggestion.scale, count, stages })
      : count ? t("learn.sources", { count, stages }) : t("learn.noEvidence");

  }

  function bindModelControls() {
    $("fitUpsets").addEventListener("click", () => {
      const slider = $("upsets");
      state.upsetsSuggestion = { signature: fitSignature(), scale: S.fitUpsets(state.fitEvidence, state.settings,
        { min: +slider.min, max: +slider.max, step: +slider.step }) };
      renderMajorLearning();
    });
    $("applyUpsets").addEventListener("click", () => {
      const suggestion = state.upsetsSuggestion;
      if (suggestion?.scale == null || suggestion.signature !== fitSignature()) return;
      state.stageUpsets = state.settings.vrsScale = suggestion.scale;
      state.upsetsSuggestion = null;
      syncControls();
      recompute();
      $("upsets").focus();
    });
    $("undoUpsets").addEventListener("click", () => {
      App.undoFittedUpsets();
      syncControls();
      recompute();
      $("upsets").focus();
    });
    $("adjustScope").addEventListener("click", (e) => {
      const button = e.target.closest("button[data-scope]");
      if (!button) return;
      adjustScope = button.dataset.scope;
      updateAdjustScope();
    });
    $("majorForm").addEventListener("change", () => {
      state.majorForm = !!state.formRows && $("majorForm").checked;
      computeAdjusts();
      renderAdjustTable();
      recompute();
    });
    $("formPreviewFormat").addEventListener("change", renderMatchup);
    $("upsetTicks").append(new Option("", S.DEFAULT_SETTINGS.vrsScale));
    const jumpToMatchup = () => {
      const target = $("gridA").querySelector(".sel");
      target?.focus({ preventScroll: true });
      $("gridA").scrollIntoView({ behavior: App.reducedMotion() ? "instant" : "smooth", block: "center" });
    };
    $("upsetHeadToHead").addEventListener("click", jumpToMatchup);

    const bindModelRange = (id, field, divisor = 1) => {
      const update = (e) => {
        state.settings[field] = +e.target.value / divisor;
        syncControls();
        recompute(false, { commit: e.type === "change" });
      };
      $(id).addEventListener("input", update);
      $(id).addEventListener("change", update);
    };
    bindModelRange("weight", "vrsWeight", 100);
    bindModelRange("scenarioWeight", "vrsWeight", 100);
    bindModelRange("upsets", "vrsScale");
    $("weightPresets").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b || +b.dataset.w / 100 === state.settings.vrsWeight) return;
      state.settings.vrsWeight = +b.dataset.w / 100; syncControls(); recompute();
    });
    $("vrsScale").addEventListener("change", (e) => {
      const v = +e.target.value;
      if (v >= 100 && v <= 1500 && v !== state.settings.vrsScale) { state.settings.vrsScale = v; syncControls(); recompute(); } else e.target.value = state.settings.vrsScale;
    });
    $("hltvMode").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b || b.dataset.mode === state.settings.hltvScaleMode) return;
      state.settings.hltvScaleMode = b.dataset.mode; recompute();
    });
    $("hltvManual").addEventListener("change", (e) => {
      const v = +e.target.value;
      if (v >= 0.1 && v <= 2 && v !== state.settings.hltvScaleManual) { state.settings.hltvScaleManual = v; recompute(); } else e.target.value = state.settings.hltvScaleManual;
    });
    $("resetModel").addEventListener("click", () => {
      state.settings = { ...S.DEFAULT_SETTINGS };
      state.stageUpsets = null;
      state.upsetsSuggestion = null;
      state.majorForm = false;
      state.eventAdjusts = {};
      state.overrides = {};
      computeAdjusts();
      renderAdjustTable();
      syncControls(); recompute();
    });
    $("adjustTable").addEventListener("change", (e) => {
      if (!e.target.classList.contains("adj")) return;
      const key = state.teams[+e.target.dataset.team].key, raw = e.target.value.trim(), v = Number(raw);
      const stageOnly = e.target.dataset.scope === "stage";
      const adjusts = stageOnly ? state.overrides : state.eventAdjusts;
      if (stageOnly && raw === "" && Object.hasOwn(adjusts, key)) delete adjusts[key];
      else if (raw !== "" && Number.isFinite(v) && v >= -600 && v <= 600 && v !== adjusts[key]) adjusts[key] = v;
      else { renderAdjustTable(); return; }
      computeAdjusts(); renderAdjustTable(); recompute();
    });
    $("adjustTable").addEventListener("click", (e) => {
      const btn = e.target.closest(".clear-override"); if (!btn) return;
      delete state.overrides[state.teams[+btn.dataset.team].key];
      computeAdjusts(); renderAdjustTable(); recompute();
    });
    $("matrixFormat").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state.matrixFmt = b.dataset.fmt;
      document.querySelectorAll("#matrixFormat button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderMatrix();
    });
    bindRankingPopover();
    document.addEventListener("click", (e) => {
      const sc = e.target.closest("[data-scroll]");
      if (sc) {
        const target = $(sc.dataset.scroll);
        if (target.hasAttribute("tabindex")) target.focus({ preventScroll: true });
        target.scrollIntoView({ behavior: App.reducedMotion() ? "instant" : "smooth", block: "start" });
      }
    });
    $("tab-model").addEventListener("click", (e) => {
      const btn = e.target.closest(".logobtn"); if (!btn) return;
      const t = +btn.dataset.team, mu = state.matchup;
      if (btn.dataset.side === "a") { if (t === mu.b) mu.b = mu.a; mu.a = t; } else { if (t === mu.a) mu.a = mu.b; mu.b = t; }
      renderMatchup();
    });
  }

  function bindRankingPopover() {
    const btn = $("biasPop").querySelector("button"), box = $("biasBox");
    if (typeof box.showPopover !== "function") { btn.hidden = box.hidden = true; return; }
    const sweep = $("sweep"), picks = $("tab-picks"), vv = window.visualViewport;
    const open = () => box.matches(":popover-open");
    const close = () => { if (open()) box.hidePopover(); };
    const visible = () => App.modelReady() && sweep.open && !picks.hidden && btn.getClientRects().length;
    // Inline geometry overrides the shared, absolutely positioned .popbox styles.
    Object.assign(box.style, { position: "fixed", inset: "auto", margin: "0" });

    function position() {
      if (!visible()) { close(); return; }
      const anchor = btn.getBoundingClientRect(), root = document.documentElement;
      const x = vv?.offsetLeft ?? 0, y = vv?.offsetTop ?? 0;
      const width = vv?.width ?? root.clientWidth, height = vv?.height ?? root.clientHeight;
      if (anchor.bottom <= y || anchor.top >= y + height || anchor.right <= x || anchor.left >= x + width) {
        close();
        return;
      }
      const gap = 8, right = x + width - gap, bottom = y + height - gap;
      const below = bottom - anchor.bottom - gap, above = anchor.top - gap - (y + gap);
      box.style.maxWidth = `${Math.max(0, width - 2 * gap)}px`;
      const naturalHeight = box.scrollHeight + box.offsetHeight - box.clientHeight;
      const placeBelow = naturalHeight <= below || below >= above;
      const space = placeBelow ? below : above;
      // If neither side has useful space, let the dialog overlap the trigger rather than crush its text.
      box.style.maxHeight = `${Math.max(0, Math.min(640, height - 2 * gap, space >= 120 ? space : height))}px`;
      const left = Math.max(x + gap, Math.min(anchor.left, right - box.offsetWidth));
      const top = Math.max(y + gap, Math.min(placeBelow ? anchor.bottom + gap : anchor.top - gap - box.offsetHeight,
        bottom - box.offsetHeight));
      box.style.left = `${left}px`;
      box.style.top = `${top}px`;
    }

    let frame = 0;
    function schedulePosition() {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (open()) position(); });
    }
    const repositionIfOpen = () => { if (open()) schedulePosition(); };
    box.addEventListener("beforetoggle", (e) => {
      const opening = e.newState === "open";
      if (opening && !visible()) { e.preventDefault(); return; }
      btn.setAttribute("aria-expanded", String(opening));
      if (opening) schedulePosition();
    });
    window.addEventListener("scroll", repositionIfOpen, { capture: true, passive: true });
    window.addEventListener("resize", repositionIfOpen);
    vv?.addEventListener("scroll", repositionIfOpen);
    vv?.addEventListener("resize", repositionIfOpen);
    const resize = new ResizeObserver(repositionIfOpen);
    resize.observe(sweep);
    resize.observe($("pickemPanel"));
    const visibility = new MutationObserver(() => { if (open() && !visible()) close(); });
    visibility.observe(sweep, { attributes: true, attributeFilter: ["open", "hidden"] });
    visibility.observe(picks, { attributes: true, attributeFilter: ["hidden"] });
    visibility.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    // Close at the start of the exit animation, before <details> actually loses its open attribute.
    sweep.querySelector("summary").addEventListener("click", close);

    document.addEventListener("click", (e) => {
      if (!App.modelReady() || !e.target.closest("[data-open-bias]")) return;
      App.showPage("picks");
      sweep.open = true;
      btn.scrollIntoView({ behavior: "instant", block: "center" });
      btn.focus({ preventScroll: true });
      box.showPopover({ source: btn });
    });
  }

  // ------------------------------------------------------------ model tab views


  let adjustScopeKey, adjustScope = "all";

  function updateAdjustScope() {
    const control = $("adjustScope");
    control.hidden = !state.formRows;
    for (const button of control.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.dataset.scope === adjustScope));
    }
    for (const row of $("adjustTable").tBodies[0].rows) {
      row.hidden = adjustScope === "form" && !state.formRows?.[row.dataset.teamKey];
    }
  }

  function renderAdjustTable() {
    const table = $("adjustTable");
    const scopeKey = `${state.event.id}/${state.stage.id}`;
    if (scopeKey !== adjustScopeKey) {
      adjustScopeKey = scopeKey;
      adjustScope = state.formRows ? "form" : "all";
    }
    const openPaths = new Set([...table.querySelectorAll("details[open]")].map(({ dataset }) => dataset.key));
    $("formControls").hidden = state.stage.id !== "stage-3";
    $("majorForm").checked = !!state.majorForm;
    $("majorForm").disabled = !state.formRows;
    $("formStatus").textContent = t(state.formRows ? "learn.formSource" : "learn.formUnavailable");
    const stage = state.stage.label;
    table.innerHTML = `<thead><tr><th>${t("common.team")}</th><th title="${t("adjust.eventTitle")}">${t("adjust.event")}</th>
      <th title="${th("adjust.stageTitle", { stage })}">${th("adjust.stageOnly", { stage })}</th><th>${t("adjust.inEffect")}</th></tr></thead><tbody>` +
      state.teams.map((tm, i) => {
        const eventWide = tm.key in state.eventAdjusts ? state.eventAdjusts[tm.key] : tm.adjust || 0;
        const hasOverride = tm.key in state.overrides;
        const form = state.formRows?.[tm.key];
        const formLabel = form && t("learn.suggestedElo", { elo: signed(form.elo) });
        const path = form ? `<details class="adjust-form-path" data-key="${esc(tm.key)}" ${openPaths.has(tm.key) ? "open" : ""}>
          <summary><span class="num">${form.wins}–${form.path.length - form.wins}</span><span class="num">${esc(formLabel)}</span></summary>
          <div class="adjust-form-detail">
            <span class="note">${th("learn.expected", { expected: fmtNum(form.expected, 1) })}</span>
            <ul>${form.path.map(({ won, opponent, probability, bo, round }) => `<li>
              <span class="adjust-form-result ${won ? "win" : "loss"}" aria-label="${th(won ? "learn.win" : "learn.loss")}">${th(won ? "learn.winShort" : "learn.lossShort")}</span>
              <span title="${th("round.n", { n: round })} · ${th("common.bo", { n: bo })}">${esc(opponent)}</span>
              <span class="num" title="${th("learn.winChance")}">${pct(probability, 0)}</span></li>`).join("")}</ul>
          </div></details>` : "";
        const usesForm = state.majorForm && form && !hasOverride;
        const stageValue = hasOverride ? state.overrides[tm.key] : usesForm ? form.elo : "";
        const applied = usesForm
          ? `<small class="adjust-form-applied">${th("learn.formTag")}</small>` : "";
        return `<tr class="${hasOverride || usesForm ? "has-override" : ""}" data-team-key="${esc(tm.key)}"><td>${teamChip(i)}${path}</td>
          <td><input class="adj num" data-scope="event" data-team="${i}" type="number" min="-600" max="600" step="1" value="${eventWide}" aria-label="${th("adjust.eventLabel", { team: tm.name })}"></td>
          <td class="override-cell"><input class="adj num" data-scope="stage" data-team="${i}" type="number" min="-600" max="600" step="1" value="${stageValue}" placeholder="—" aria-label="${th("adjust.stageLabel", { stage, team: tm.name })}">
            ${hasOverride ? `<button class="iconbtn clear-override" data-team="${i}" title="${th("adjust.clearTitle", { stage })}" aria-label="${th("adjust.clearLabel", { stage, team: tm.name })}">×</button>` : ""}</td>
          <td class="num"><b>${signed(state.adjusts[i])}</b>${applied}</td></tr>`;
      }).join("") + "</tbody>";
    updateAdjustScope();
  }


  function renderMatchup() {
    if (!App.modelReady()) return;
    const { a, b } = state.matchup, m = state.model;
    const grid = (side, chosen, other) => state.teams.map((tm, i) => `<button class="logobtn ${i === chosen ? "sel" : ""} ${i === other ? "taken" : ""}" data-side="${side}" data-team="${i}"
      aria-pressed="${i === chosen}" title="${esc(tm.name)} · VRS ${tm.vrs} · HLTV ${tm.hltv}" aria-label="${esc(tm.name)}">${teamLogo(i)}</button>`).join("");
    $("gridA").innerHTML = grid("a", a, b);
    $("gridB").innerHTML = grid("b", b, a);
    const ta = state.teams[a], tb = state.teams[b];
    $("matchupHead").innerHTML = `<div class="side a"><span class="biglogo">${teamLogo(a)}</span><b>${esc(ta.name)}</b><small class="muted num">VRS ${ta.vrs} · HLTV ${ta.hltv}</small></div>
      <span class="vs">${t("common.vs")}</span>
      <div class="side b"><span class="biglogo">${teamLogo(b)}</span><b>${esc(tb.name)}</b><small class="muted num">VRS ${tb.vrs} · HLTV ${tb.hltv}</small></div>`;
    const bo1 = t("common.bo1"), bo3 = t("common.bo3");
    const rows = [
      [`${t("common.vrsOnly")} (${bo1})`, S.pairProb(m.vrsNats, a, b)],
      [`${t("common.hltvOnly")} (${bo1})`, S.pairProb(m.hltvNats, a, b)],
      [t("h2h.blend", { bo: bo1 }), m.prob[a][b]],
      [t("h2h.blend", { bo: bo3 }), S.seriesProb(m.prob[a][b])],
    ];
    $("formPreviewTeams").textContent = t("learn.previewTeams", { team: ta.name, opponent: tb.name });
    const format = +$("formPreviewFormat").value;
    const zero = state.teams.map(() => 0);
    const chance = (settings, adjusts) => S.seriesProb(S.buildModel(state.teams, settings, adjusts).prob[a][b], format);
    const defaultChance = chance({ ...state.settings, vrsScale: S.DEFAULT_SETTINGS.vrsScale }, zero);
    const selectedChance = chance(state.settings, zero);
    const manualChance = chance(state.settings, state.manualAdjusts);
    const finalChance = S.seriesProb(m.prob[a][b], format);
    const comparison = [
      ["learn.defaultOdds", defaultChance, defaultChance],
      ["learn.selectedOdds", selectedChance, defaultChance],
      ["learn.manualOdds", manualChance, selectedChance],
      ...(state.majorForm ? [["learn.formOdds", finalChance, manualChance]] : []),
    ];
    $("formPreview").innerHTML = comparison.map(([label, probability, prior], index) =>
      `<div><dt>${th(label)}</dt><dd class="num">${pct(probability, 1)}${index ? ` <small>${esc(t("learn.delta", {
        value: `${probability - prior >= 0.0005 ? "+" : ""}${fmtNum(Math.round((probability - prior) * 1000) / 10, 1)}`,
      }))}</small>` : ""}</dd></div>`).join("");
    $("matchupRows").innerHTML = rows.map(([label, p]) => `<div class="prob-row"><span class="lbl">${label}</span>
      <div class="probbar" role="img" aria-label="${esc(ta.name)} ${pct(p, 0)}, ${esc(tb.name)} ${pct(1 - p, 0)}">
      <span class="a num" style="width:${(p * 100).toFixed(1)}%">${pct(p, 0)}</span><span class="b num">${pct(1 - p, 0)}</span></div></div>`).join("");
  }

  function renderMatrix() {
    if (!App.modelReady()) return;
    const m = state.model, bo3 = state.matrixFmt === "bo3";
    const head = state.teams.map((tm, i) => `<th title="${esc(tm.name)}">${teamLogo(i)}</th>`).join("");
    const body = state.teams.map((tm, a) => `<tr><th class="rowh" scope="row">${teamChip(a)}</th>` +
      state.teams.map((_, b) => {
        if (a === b) return `<td class="self">–</td>`;
        const p = bo3 ? S.seriesProb(m.prob[a][b]) : m.prob[a][b];
        return `<td class="num heat ${p >= 0.5 ? "good" : "bad"}" style="--v:${Math.min(1, Math.abs(p - 0.5) * 2).toFixed(2)}" title="${th("h2h.beats", { a: tm.name, b: state.teams[b].name, chance: pct(p) })}">${Math.round(p * 100)}</td>`;
      }).join("") + "</tr>").join("");
    $("matrix").innerHTML = `<thead><tr><th class="rowh"></th>${head}</tr></thead><tbody>${body}</tbody>`;
  }

  function renderAbout() {
    if (!App.modelReady()) return;
    const sources = (state.stage.sources || []).map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(" · ");
    const asOf = state.stage.ratingsAsOf || {};
    const chip = (cls, key) => `<span class="chip ${cls}">${t("about.chip." + key)}</span>`;
    $("about").innerHTML = `
      <h2>${t("about.how")}</h2>
      <ul>
        <li>${t("about.how1")}</li>
        <li>${t("about.how2", { g: fmtNum(S.GLICKO_G, 3) })}</li>
        <li>${t("about.how3")}</li>
        <li>${t("about.how4")}</li>
        <li>${t("about.how5")}</li>
      </ul>
      <h2>${t("about.checked")}</h2>
      <ul>
        <li>${chip("ok", "verified")}${t("about.check1")}</li>
        <li>${chip("fix", "fixed")}${t("about.check2")}</li>
        <li>${chip("fix", "fixed")}${t("about.check3")}</li>
        <li>${chip("assume", "assumption")}${t("about.check4")}</li>
        <li>${chip("assume", "assumption")}${t("about.check5")}</li>
      </ul>
      <p class="note">${th("about.ratings", { vrs: asOf.vrs ? App.fmtDate(asOf.vrs) : t("common.na"), hltv: asOf.hltv ? App.fmtDate(asOf.hltv) : t("common.na") })} ${t("about.sources")} ${sources}</p>`;
  }

  function teamRows() {
    const { counts, count } = viewData();
    return state.teams.map((t, i) => {
      const f = counts[i].map((c) => c / count);
      return { i, seed: i + 1, name: t.name, f, qual: f[0] + f[1] + f[2] };
    });
  }

  /** Playoffs: chance to win the quarterfinal, reach the final and win the title, per team. */
  function renderPlayoffOdds() {
    const { counts, count } = viewData();
    const rows = state.teams.map((t, i) => {
      const c = counts[i].map((x) => x / count);
      return { i, qf: c[1] + c[2] + c[3], final: c[2] + c[3], title: c[3] };
    }).sort((a, b) => b.title - a.title || a.i - b.i);
    const max = { qf: Math.max(...rows.map((r) => r.qf)) || 1, final: Math.max(...rows.map((r) => r.final)) || 1, title: Math.max(...rows.map((r) => r.title)) || 1 };
    const cell = (p, k) => (p < 0.0005 ? `<td class="heat zero num">–</td>` : `<td class="heat num good" style="--v:${(p / max[k]).toFixed(2)}">${pct(p)}</td>`);
    $("finishTable").innerHTML = `<thead><tr><th>#</th><th>${t("common.team")}</th><th>${t("odds.winQf")}</th><th>${t("odds.reachFinal")}</th><th>${t("odds.winTitle")}</th></tr></thead><tbody>` +
      rows.map((r) => `<tr><td class="seed num">${r.i + 1}</td><td>${teamChip(r.i)}</td>${cell(r.qf, "qf")}${cell(r.final, "final")}${cell(r.title, "title")}</tr>`).join("") + "</tbody>";
  }

  function renderMany() {
    if (!App.modelReady() || !state.many.data) return;
    $("finishLede").innerHTML = th("odds.lede", { view: viewLabel() });
    if (state.many.data.type === "playoffs") { renderPlayoffOdds(); renderSensitivity(); return; }
    const rows = teamRows();
    const { key, dir } = state.many.sort;
    const val = (r) => (key === "seed" ? r.seed : key === "name" ? r.name : key === "qual" ? r.qual : r.f[+key.slice(1)]);
    const sorted = [...rows].sort((a, b) => {
      const x = val(a), y = val(b);
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir || a.seed - b.seed;
    });
    const colMax = S.FINISHES.map((_, c) => Math.max(...rows.map((r) => r.f[c])) || 1);

    const cols = [["seed", "#"], ["name", t("common.team")], ...S.FINISHES.map((l, c) => ["f" + c, l]), ["qual", t("odds.qualify")]];
    const head = cols.map(([k, label]) => `<th scope="col" aria-sort="${k === key ? (dir > 0 ? "ascending" : "descending") : "none"}">
      <button data-sort="${k}">${label}${k === key ? (dir > 0 ? " ▲" : " ▼") : ""}</button></th>`).join("") + `<th>${t("odds.mostLikely")}</th>`;
    const body = sorted.map((r, pos) => {
      const best = r.f.indexOf(Math.max(...r.f));
      const cut = key === "qual" && dir < 0 && pos === 7 ? "cut" : "";
      const cells = r.f.map((p, c) => p < 0.0005
        ? `<td class="heat zero num">–</td>`
        : `<td class="heat num ${c < 3 ? "good" : "bad"}" style="--v:${(p / colMax[c]).toFixed(2)}">${pct(p)}</td>`).join("");
      return `<tr class="${cut}"><td class="seed num">${r.seed}</td><td>${teamChip(r.i)}</td>${cells}
        <td class="qualcell"><div class="qualbar"><i style="width:${(r.qual * 90).toFixed(1)}px"></i><b class="num">${pct(r.qual)}</b></div></td>
        <td><span class="likely ${best < 3 ? "good" : "bad"}">${S.FINISHES[best]}</span> <span class="muted num">${pct(r.f[best], 0)}</span></td></tr>`;
    }).join("");
    $("finishTable").innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>`;

    const top = (arr, k = 3) => arr.slice(0, k);
    const list = (title, items) => `<div class="insight"><h3>${title}</h3><ol>${items.map(([i, p]) => `<li>${teamChip(i)}<b>${pct(p)}</b></li>`).join("")}</ol></div>`;
    const by = (fn, d = -1) => [...rows].sort((a, b) => (fn(a) - fn(b)) * d).map((r) => [r.i, fn(r)]);
    const tossups = [...rows].sort((a, b) => Math.abs(a.qual - 0.5) - Math.abs(b.qual - 0.5)).map((r) => [r.i, r.qual]);
    renderSensitivity();
    $("insights").innerHTML =
      list(t("odds.likely30"), top(by((r) => r.f[0]))) +
      list(t("odds.likely03"), top(by((r) => r.f[5]))) +
      list(t("odds.safest"), top(by((r) => r.qual))) +
      list(t("odds.tossups"), top(tossups));
  }

  /** Qualify chance with HLTV only vs VRS only, for the teams whose fate depends most on the ranking. */
  function renderSensitivity() {
    const d = state.many.data;
    const qual = d.type === "playoffs" ? (run) => run.counts.map((c) => c[3] / run.count)
      : (run) => run.counts.map((c) => (c[0] + c[1] + c[2]) / run.count);
    const h = qual(d.runs[0]), v = qual(d.runs[SWEEP.length - 1]);
    const order = state.teams.map((_, i) => i).sort((a, b) => Math.abs(v[b] - h[b]) - Math.abs(v[a] - h[a]));
    $("sensitivity").innerHTML = order.map((i) => {
      const gap = v[i] - h[i], lo = Math.min(v[i], h[i]);
      const who = Math.abs(gap) < 0.005 ? `<span class="muted">${t("odds.same")}</span>`
        : `<span class="${gap > 0 ? "v" : "h"}">${gap > 0 ? "VRS" : "HLTV"} +${Math.round(Math.abs(gap) * 100)}</span>`;
      return `<div class="srow" title="${th("odds.sensTitle", { team: state.teams[i].name, h: pct(h[i]), v: pct(v[i]) })}">${teamChip(i)}
        <div class="dumb"><i class="bar" style="left:${(lo * 100).toFixed(1)}%;width:${(Math.abs(gap) * 100).toFixed(1)}%"></i>
        <i class="dot h" style="left:${(h[i] * 100).toFixed(1)}%"></i><i class="dot v" style="left:${(v[i] * 100).toFixed(1)}%"></i></div>
        <span class="gap num">${who}</span></div>`;
    }).join("");
  }

  function bindManyControls() {
    $("finishTable").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-sort]"); if (!b) return;
      const s = state.many.sort, k = b.dataset.sort;
      state.many.sort = { key: k, dir: s.key === k ? -s.dir : (k === "seed" || k === "name" ? 1 : -1) };
      renderMany();
    });
    const setCount = (n) => {
      n = Math.max(100, Math.min(MAX_PER_WEIGHT, Math.round(n) || 50000));
      state.many.count = n; $("count").value = n; updateModelLabels(); save(); requestMany(0);
    };
    $("countPresets").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setCount(+b.dataset.count); });
    $("count").addEventListener("change", (e) => setCount(+e.target.value));
    $("seed").addEventListener("change", (e) => {
      const v = Math.max(0, Math.min(4294967295, Math.round(+e.target.value) || 0));
      state.many.seed = v; e.target.value = v; save(); requestMany(0);
    });
    $("run").addEventListener("click", () => {
      state.many.seed = (state.many.seed + 1) >>> 0; $("seed").value = state.many.seed; save(); requestMany(0);
    });
  }

  Object.assign(App, { renderPlayoffOdds, syncControls, updateModelLabels, bindModelControls, renderAdjustTable, renderMatchup, renderMatrix, renderAbout, teamRows, renderMany, renderSensitivity, bindManyControls });
})();
