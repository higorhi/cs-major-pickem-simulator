/* Named Swiss drafts and the read-only A/B comparison in Bracket. */
(() => {
  "use strict";
  const App = window.App;
  const { S, $, state, t, esc, pct, store } = App;
  const panel = $("draftCompare"), chooser = $("draftChooser"), dialog = $("draftNameDialog");
  const libraries = new Map();
  const libraryButtons = $("draftLibrary"), overwriteDialog = $("draftOverwriteDialog");
  const overwriteTarget = $("draftOverwriteTarget");

  let scope, library, comparing = false, job, naming;

  function enabled() {
    return state.stage?.type === "swiss" && App.simulatable(state.stage);
  }

  function markup(node, html) {
    if (node.dataset.markup === html) return;
    node.innerHTML = html;
    node.dataset.markup = html;
  }

  const MAX_COMPARE = 3;
  const drafted = (id) => library.drafts.find((draft) => draft.id === id);
  const canEdit = () => state.replay == null;

  function selectDefaults() {
    const available = library.drafts.map(({ id }) => id);
    library.compared = library.compared.filter((id) => available.includes(id));
    if (available.length <= MAX_COMPARE) {
      for (const id of available) if (!library.compared.includes(id)) library.compared.push(id);
    }
  }

  function persist(drafts) {
    const eventId = state.event.id, stageId = state.stage.id;
    const latest = store.readNamedDrafts(eventId, stageId);
    const before = new Map(library.drafts.map((draft) => [draft.id, draft]));
    const after = new Map(drafts.map((draft) => [draft.id, draft]));
    const changes = new Map(library.unsaved);
    for (const id of before.keys()) if (!after.has(id)) changes.set(id, null);
    for (const [id, draft] of after) if (before.get(id) !== draft) changes.set(id, draft);
    const merged = new Map((latest ?? library.drafts).map((draft) => [draft.id, draft]));
    for (const [id, draft] of changes) {
      if (draft) merged.set(id, draft);
      else merged.delete(id);
    }
    const stored = [...merged.values()];
    const result = latest === null && !store.newerData ? "session" : store.writeNamedDrafts(eventId, stageId, stored);
    if (result === "protected") {
      window.alert(t("draft.protected"));
      return false;
    }
    library.drafts = stored;
    library.unsaved = result === "session" ? changes : null;
    library.sessionOnly = result === "session";
    selectDefaults();
    return true;
  }

  function showCompare() {
    comparing = true;
    render();
    $("draftCompareTitle").focus();
  }

  function editName(draft = null) {
    naming = { scope, draft };
    $("draftNameTitle").textContent = t(draft ? "draft.rename" : "draft.saveNew");
    $("draftName").value = draft?.name ?? "";
    $("draftSaveCompare").hidden = !!draft || library.drafts.length === 0;
    dialog.showModal();
    $("draftName").focus();
  }

  function saveDraft(draft) {
    const current = workingSnapshot();
    if (!persist(library.drafts.map((item) => item === draft ? { ...item, pins: current.pins } : item))) return false;
    library.previous ??= current;
    library.loaded = library.anchor = draft.id;
    return true;
  }

  function openOverwrite() {
    if (!canEdit() || !library?.drafts.length) return;
    const loaded = drafted(library.loaded);
    if (loaded) {
      if (hasEditedPins(loaded, workingSnapshot()) && saveDraft(loaded)) {
        render();
        libraryButtons.querySelector('[aria-pressed="true"]')?.focus();
      }
      return;
    }
    markup(overwriteTarget, `<option value="">${esc(t("draft.choose"))}</option>` +
      library.drafts.map(({ id, name }) => `<option value="${esc(id)}">${esc(name)}</option>`).join(""));
    overwriteTarget.value = "";
    overwriteDialog.showModal();
    overwriteTarget.focus();
  }

  function workingSnapshot() {
    return { pins: App.canonicalPins(), entry: state.single.entry, projected: state.single.projected };
  }

  function hasEditedPins(draft, current) {
    const keys = (pins) => pins.map(({ round, a, b, winner }) =>
      JSON.stringify([round, ...[a, b].sort(), winner])).sort().join("|");
    return keys(draft.pins) !== keys(current.pins);
  }

  function applyWorking(snapshot) {
    App.installPins(snapshot.pins);
    state.single.undoPins = null;
    state.single.pinNotice = null;
    state.single.notice = "";
    state.single.entry = snapshot.entry;
    state.single.projected = snapshot.projected;
    App.saveBracketDraft();
    comparing = false;
    App.renderScenario();
  }

  function loadDraft(draft) {
    if (!canEdit()) return;
    const loaded = drafted(library.loaded);
    const current = workingSnapshot();
    if (loaded && hasEditedPins(loaded, current) && !window.confirm(t("draft.discard"))) return;
    if (loaded === draft) {
      const previous = library.previous ?? current;
      library.loaded = library.previous = null;
      applyWorking(previous);
    } else {
      library.previous ??= current;
      library.loaded = library.anchor = draft.id;
      applyWorking({ pins: draft.pins, entry: "pin", projected: false });
    }
    [...libraryButtons.querySelectorAll("button")].find((button) => button.dataset.draftId === draft.id)?.focus();
  }

  const matchup = ({ a, b }) => `<span class="draft-matchup">${App.teamChip(a)}<small>${esc(t("watch.versus"))}</small>${App.teamChip(b)}</span>`;

  const draftNameCells = (pair) => pair.map(({ name }) =>
    `<th class="draft-name" scope="col">${esc(name)}</th>`).join("");

  function assumptionsHTML(differences, pair) {
    if (!differences.winners.length) return `<p class="note">${esc(t("draft.sameWinners"))}</p>`;
    return `<table class="draft-metrics draft-winners"><thead><tr>
      <th scope="col">${esc(t("draft.matchup"))}</th>${draftNameCells(pair)}</tr></thead>
      <tbody>${differences.winners.map((matches) => `<tr class="draft-result-row">
        <th scope="row">${matchup(matches[0])}</th>
        ${matches.map(({ winner }) => `<td>${winner == null ? esc(t("draft.unpinned")) : App.teamChip(winner)}</td>`).join("")}
      </tr>`).join("")}</tbody></table>`;
  }

  function fixtureHTML(differences, drafts) {
    const rounds = new Map();
    for (const pair of differences.fixtures) {
      const round = pair.find(Boolean).round;
      if (!rounds.has(round)) rounds.set(round, []);
      rounds.get(round).push(pair);
    }
    return [...rounds].sort(([a], [b]) => a - b).map(([round, pairs]) => `<section class="draft-fixture-round">
      <h4>${esc(App.scenarioRoundName(round))}</h4>
      <div class="draft-fixtures-grid">${drafts.map(({ name }, index) => {
        const matches = pairs.map((pair) => pair[index]).filter(Boolean);
        return `<section><h5 class="draft-name">${esc(name)}</h5>
          ${matches.length ? `<ul>${matches.map((match) => `<li>
            ${matchup(match)}
            <small>${match.winner == null ? esc(t("draft.unpinned")) : esc(t("draft.fixtureWinner", {
              team: state.teams[match.winner].name,
            }))}</small>
          </li>`).join("")}</ul>` : `<p class="note">${esc(t("draft.noUniqueFixtures"))}</p>`}</section>`;
      }).join("")}</div></section>`).join("");
  }

  function inactiveHTML(sides, drafts) {
    if (!sides.some(({ inactive }) => inactive.length)) return "";
    const name = (key) => state.teams.find((team) => team.key === key)?.name ?? key;
    return `<div class="draft-fixtures-grid">${sides.map(({ inactive }, index) => `<section>
      <h5 class="draft-name">${esc(drafts[index].name)}</h5>
      ${inactive.length ? `<ul>${inactive.map(({ round, a, b, winner, reason }) => `<li>
        <span>${esc(App.scenarioRoundName(round))} · ${esc(name(a))} ${esc(t("watch.versus"))} ${esc(name(b))}</span>
        <small>${esc(t("draft.inactivePin", { team: name(winner), reason: t(reason === "recorded" ? "draft.recorded" : "draft.unavailable") }))}</small>
      </li>`).join("")}</ul>` : `<p class="note">${esc(t("draft.noInactive"))}</p>`}
    </section>`).join("")}</div>`;
  }

  function summaryJob(drafts, fixed, cards) {
    const key = JSON.stringify([App.sweepKey(fixed), state.many.view, state.target, cards.map(({ slots }) => slots), drafts.map(({ pins }) => pins)]);
    if (job?.key === key) return job;
    const active = job = { key, sides: drafts.map(({ pins }) => S.resolveSwissDraft(pins, state.stage.keys, fixed, state.stage.series)) };
    active.differences = S.swissDraftDifferences(...active.sides);
    const flattened = cards.map(({ slots }) => S.flattenCard(slots));
    active.values = active.sides.map((side) => side.finish ? {
      complete: true, cards: flattened.map((card) => S.hitsFor(side.finish, card)),
      teams: Array.from(side.finish, (finish) => Number(finish < 3)),
    } : null);
    if (active.values.every(Boolean) || !App.modelReady()) return active;
    const weights = state.many.view === "avg" ? App.SWEEP : [App.SWEEP[state.many.view]];
    const models = weights.map((vrsWeight) => S.buildModel(state.teams, { ...state.settings, vrsWeight }, state.adjusts).prob);
    const steps = S.forecastSwissDrafts({ sides: active.sides, cards: flattened, fixed, models, target: state.target,
      count: Math.min(state.many.count, models.length > 1 ? 512 : 2048), seed: state.many.seed, series: state.stage.series });
    active.pending = true;
    function slice() {
      if (job !== active || !comparing) return;
      try {
        const deadline = performance.now() + 7;
        do {
          const next = steps.next();
          if (next.done) {
            active.values = next.value;
            active.pending = false;
            render();
            return;
          }
        } while (performance.now() < deadline);
        setTimeout(slice, 0);
      } catch (error) {
        console.error(error);
        active.pending = false;
        render();
      }
    }
    setTimeout(slice, 0);
    return active;
  }

  function cardMetrics(card, side, value, index) {
    const progress = S.cardProgress(card.slots, side.wins, side.losses);
    const score = side.finish ? value.cards[index] : progress.correct;
    const settled = S.draftTargetOutcome({ correct: score, open: side.finish ? 0 : progress.open }, state.target);
    return {
      status: t(side.finish ? "draft.finalScore" : "draft.scoreSoFar", { score: App.fmtInt(score),
        total: S.TOTAL_PICKS, n: App.fmtInt(progress.open) }),
      chance: settled ?? value?.cards[index],
      estimated: settled == null,
    };
  }

  function teamMetrics(_team, side, value, index) {
    const qualified = side.wins[index] >= 3, eliminated = side.losses[index] >= 3;
    return {
      status: t(qualified ? "draft.qualified" : eliminated ? "draft.eliminated" : "draft.stillOpen"),
      chance: qualified ? 1 : eliminated ? 0 : value?.teams[index],
      estimated: !qualified && !eliminated,
    };
  }

  function metricTable(items, active, type, pair) {
    const { values, pending, sides } = active;
    const scoreRow = type === "cards" ? cardMetrics : teamMetrics;
    const rows = items.map((item, index) => {
      const cells = sides.map((side, i) => scoreRow(item, side, values[i], index));
      const chances = cells.map(({ chance }) => chance);
      const shift = chances.some((chance) => chance == null) ? null : pair.length === 2
        ? chances[1] - chances[0] : Math.max(...chances) - Math.min(...chances);
      return { name: type === "cards" ? esc(item.name) : App.teamChip(index), cells, shift };
    }).sort((a, b) => Math.abs(b.shift ?? 0) - Math.abs(a.shift ?? 0));
    const showDelta = rows.some(({ shift }) => shift != null);
    const renderCell = ({ status, chance, estimated }) => {
      const probability = chance == null ? t(pending ? "draft.loading" : "draft.noOdds") : pct(chance, estimated ? 1 : 0);
      return `<td><div class="draft-metric-cell"><strong class="num">${esc(probability)}</strong>
        ${chance != null && estimated ? `<small>${esc(t("draft.estimate"))}</small>` : ""}
        <span>${esc(status)}</span></div></td>`;
    };
    return `<table class="draft-metrics"><thead><tr><th scope="col">${esc(t(type === "cards" ? "draft.card" : "draft.team"))}</th>
      ${draftNameCells(pair)}
      ${showDelta ? `<th class="draft-delta" scope="col">${esc(t(pair.length === 2 ? "draft.change" : "draft.spread"))}</th>` : ""}</tr></thead>
      <tbody>${rows.map(({ name, cells, shift }) => {
        const rounded = Math.round(Math.abs((shift ?? 0) * 1000));
        const change = rounded ? (pair.length === 3 ? "" : shift < 0 ? "−" : "+") + t("watch.gapShort", { n: App.fmtNum(rounded / 10, 1) }) : "—";
        return `<tr><th scope="row">${name}</th>${cells.map(renderCell).join("")}
          ${showDelta ? `<td class="num draft-shift" data-direction="${rounded && pair.length === 2 ? Math.sign(shift) : 0}">${esc(change)}</td>` : ""}</tr>`;
      }).join("")}</tbody></table>`;
  }

  function disclosure(key, label, body) {
    if (!body) return "";
    return `<details data-draft-details="${key}"><summary>${esc(t(label))}</summary>${body}</details>`;
  }

  function renderComparison() {
    const pair = library.compared.map(drafted).filter(Boolean);
    const atLimit = pair.length >= MAX_COMPARE;
    chooser.hidden = library.drafts.length <= MAX_COMPARE;
    if (!chooser.hidden) {
      const focused = document.activeElement?.dataset.compareDraft;
      markup(chooser, library.drafts.map(({ id, name }) => `<button type="button" class="btn small draft-name draft-compare-choice"
          data-compare-draft="${esc(id)}">${esc(name)}</button>`).join(""));
      chooser.querySelectorAll("button").forEach((button) => {
        const selected = library.compared.includes(button.dataset.compareDraft);
        button.setAttribute("aria-pressed", String(selected));
        button.disabled = atLimit && !selected;
        if (focused === button.dataset.compareDraft && !button.disabled && document.activeElement !== button) button.focus();
      });
    }
    $("draftChoiceHint").hidden = chooser.hidden;
    $("draftChoiceHint").textContent = t(atLimit ? "draft.choiceFull" : "draft.choice");
    panel.classList.toggle("has-three-drafts", pair.length === 3);
    $("draftSwap").hidden = pair.length !== 2;
    const fixed = new Map(App.activeResults());
    const point = state.replay == null ? t("tracking.live") : App.timelinePointLabel(state.replay);
    $("draftContext").textContent = t("draft.context", { point, n: state.target });
    if (pair.length < 2) {
      job = null;
      markup($("draftDifferences"), `<p>${esc(t(library.drafts.length < 2 ? "draft.needTwo" : "draft.chooseTwo"))}</p>`);
      markup($("draftCards"), "");
      markup($("draftDetails"), "");
      return;
    }
    const cards = state.cards.filter((card) => S.isCardValid(card.slots));
    const active = summaryJob(pair, fixed, cards);
    const fixtureNote = active.differences.fixtures.length ? `<p class="note">${esc(t("draft.fixtureNote"))}</p>` : "";
    markup($("draftDifferences"), `<h3>${esc(t("draft.winners"))}</h3>${assumptionsHTML(active.differences, pair)}${fixtureNote}`);
    markup($("draftCards"), `<h3>${esc(t("draft.cardImpact"))}</h3>
      ${cards.length ? `<p class="note">${esc(t("draft.cardChanceHelp", { n: state.target }))}</p>${metricTable(cards, active, "cards", pair)}` : `<p>${esc(t("draft.noCards"))}</p>`}`);
    const inactive = inactiveHTML(active.sides, pair);
    const extra = $("draftDetails");
    const open = [...extra.querySelectorAll("details[open]")].map((details) => details.dataset.draftDetails);
    markup(extra, disclosure("fixtures", "draft.fixtures", fixtureHTML(active.differences, pair)) +
      disclosure("inactive", "draft.inactive", inactive) +
      disclosure("teams", "draft.teams", `<p class="note">${esc(t("draft.teamChanceHelp"))}</p>
        ${metricTable(state.teams, active, "teams", pair)}`));
    extra.querySelectorAll("details").forEach((details) => { details.open = open.includes(details.dataset.draftDetails); });
  }

  function renderLibrary(loaded, dirty) {
    libraryButtons.hidden = !library.drafts.length;
    const actions = $("draftPillActions").innerHTML;
    // Keep the same pill nodes when selection changes so their width can animate.
    markup(libraryButtons, library.drafts.map(({ id, name }) =>
      `<div class="draft-pill" data-draft-pill="${esc(id)}">
        <button type="button" class="draft-library-button draft-name" data-draft-id="${esc(id)}" title="${esc(name)}">${esc(name)}</button>
        <div class="draft-pill-reveal"><div class="draft-icon-actions"><span class="draft-dirty-dot" aria-hidden="true"></span>${actions}</div></div>
      </div>`).join(""));
    libraryButtons.querySelectorAll("[data-draft-pill]").forEach((pill) => {
      const selected = pill.dataset.draftPill === loaded?.id;
      const changed = selected && dirty;
      pill.classList.toggle("is-selected", selected);
      pill.classList.toggle("is-dirty", changed);
      const button = pill.querySelector("[data-draft-id]");
      const label = changed ? t("draft.unsavedName", { name: button.textContent }) : button.textContent;
      button.setAttribute("aria-label", label);
      button.title = label;
      button.setAttribute("aria-pressed", String(selected));
      button.disabled = !canEdit();
      pill.querySelector(".draft-pill-reveal").inert = !selected;
    });
    App.applyStatic(libraryButtons);
  }

  function render() {
    const nextScope = enabled() ? JSON.stringify([state.event.id, state.stage.id]) : null;
    if (nextScope !== scope) {
      scope = nextScope;
      comparing = false;
      if (dialog.open) dialog.close();
      if (overwriteDialog.open) overwriteDialog.close();
      if (scope && !libraries.has(scope)) libraries.set(scope, {
        drafts: store.readNamedDrafts(state.event.id, state.stage.id) ?? [], compared: [],
      });
      library = libraries.get(scope);
      if (library) selectDefaults();
    }
    if (App.currentPage() !== "bracket") {
      comparing = false;
      if (dialog.open) dialog.close();
      if (overwriteDialog.open) overwriteDialog.close();
    }
    panel.hidden = !comparing || !library;
    $("tab-bracket").classList.toggle("is-draft-comparing", !panel.hidden);
    if (library) {
      const loaded = drafted(library.loaded);
      const dirty = !!loaded && hasEditedPins(loaded, workingSnapshot());
      renderLibrary(loaded, dirty);
      $("draftSaveNew").disabled = !canEdit();
      $("draftSave").disabled = !canEdit() || !library.drafts.length || (!!loaded && !dirty);
      $("draftStatus").textContent = library.sessionOnly ? t("draft.session") : "";
    }
    if (panel.hidden) job = null;
    else renderComparison();
  }

  $("draftOpen").addEventListener("click", showCompare);
  $("draftClose").addEventListener("click", () => {
    comparing = false;
    render();
    $("draftOpen").focus();
  });
  $("draftSwap").addEventListener("click", () => {
    library.compared.reverse();
    renderComparison();
  });
  $("draftSaveNew").addEventListener("click", () => editName());
  $("draftSave").addEventListener("click", openOverwrite);
  $("draftOverwriteCancel").addEventListener("click", () => overwriteDialog.close());
  $("draftOverwriteForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const target = drafted(overwriteTarget.value);
    if (!target || !canEdit()) return;
    if (!saveDraft(target)) return;
    overwriteDialog.close();
    render();
    libraryButtons.querySelector('[aria-pressed="true"]')?.focus();
  });
  $("draftCancel").addEventListener("click", () => dialog.close());
  $("draftNameForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = $("draftName").value.trim();
    if (!name || naming?.scope !== scope) return;
    const existing = naming.draft;
    const id = existing?.id ?? (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);
    const previous = drafted(library.anchor)?.id ?? library.compared[0];
    const draft = { id, name, pins: existing?.pins ?? App.canonicalPins() };
    if (!persist(existing ? library.drafts.map((item) => item.id === id ? draft : item) : [...library.drafts, draft])) return;
    dialog.close();
    if (!existing) {
      library.previous ??= workingSnapshot();
      library.loaded = library.anchor = id;
      if (event.submitter?.value === "compare" && previous) {
        if (library.drafts.length > MAX_COMPARE) library.compared = [previous, id];
        showCompare();
        return;
      }
      $("draftSaveNew").focus();
    }
    render();
    if (existing && !comparing) libraryButtons.querySelector('[aria-pressed="true"]')?.focus();
  });
  chooser.addEventListener("click", (event) => {
    const id = event.target.closest("[data-compare-draft]")?.dataset.compareDraft;
    if (!id || !drafted(id)) return;
    const index = library.compared.indexOf(id);
    if (index >= 0) library.compared.splice(index, 1);
    else if (library.compared.length < MAX_COMPARE) library.compared.push(id);
    renderComparison();
  });

  function manageDraft(action, draft, restoreFocus) {
    if (!draft) return;
    if (action === "rename") editName(draft);
    if (action === "delete" && window.confirm(`${t("draft.confirmDelete")}\n\n${draft.name}`)) {
      if (persist(library.drafts.filter(({ id }) => id !== draft.id))) {
        if (library.loaded === draft.id) library.loaded = library.previous = null;
        render();
        restoreFocus();
      }
    }
  }

  libraryButtons.addEventListener("click", (event) => {
    const pill = event.target.closest("[data-draft-pill]");
    const draft = pill && drafted(pill.dataset.draftPill);
    if (!draft) return;
    const action = event.target.closest("[data-draft-action]");
    if (!action) {
      if (event.target.closest("[data-draft-id]")) loadDraft(draft);
      return;
    }
    if (library.loaded !== draft.id) return;
    manageDraft(action.dataset.draftAction, draft, () => {
      (libraryButtons.querySelector("[data-draft-id]:enabled") ?? $("draftSaveNew")).focus();
    });
  });

  App.namedDrafts = { render };
})();
