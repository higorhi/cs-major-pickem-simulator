/* Export and import Pick’Em cards (only cards: no results, settings or simulations). */
(() => {
  "use strict";

  const App = window.App;
  const { S, $, esc, state, save, store } = App;

  /** Cards of every stage of the current event, by team key (current stage from memory, others from storage). */
  function allStageCards() {
    const out = {};
    for (const st of state.event.stages) {
      if (st.id === state.stage.id && state.stage.keys) out[st.id] = S.cardsToKeys(state.cards, state.stage.keys);
      else out[st.id] = ((store.readStage(state.event.id, st.id) || {}).cards) || [];
    }
    return out;
  }
  const filled = (c) => (c.picks || c.slots.flat()).filter((k) => k != null).length;
  const stageLabel = (id) => state.event.stages.find((s) => s.id === id)?.label || id;

  function openDialog(html) {
    const dlg = $("cardsDialog");
    $("cardsDialogBody").innerHTML = html;
    if (!dlg.open) dlg.showModal();
  }
  const closeDialog = () => { const dlg = $("cardsDialog"); dlg.classList.add("closing"); setTimeout(() => { dlg.classList.remove("closing"); dlg.close(); }, 180); };

  function openExport() {
    const exported = S.exportCards(state.event, allStageCards());
    const stages = Object.entries(exported.stages);
    if (!stages.length) { openDialog(`<h2>Export cards</h2><p class="note">You have no cards to export yet.</p><div class="dlg-actions"><button class="btn" data-dlg-close>Close</button></div>`); return; }
    const code = S.toShareCode(exported);
    openDialog(`<h2>Export cards</h2>
      <p class="note">Only your cards are exported: no results, settings or simulations. A friend can import them and build on top.</p>
      <ul class="dlg-list">${stages.map(([id, cards]) => `<li><b>${esc(stageLabel(id))}</b> ${cards.map((c) => `${esc(c.name)} <span class="muted">${filled(c)}/${c.picks ? 7 : 10}</span>`).join(" · ")}</li>`).join("")}</ul>
      <label class="field">Share code (paste it in Discord)<textarea id="shareCode" readonly rows="3">${esc(code)}</textarea></label>
      <div class="dlg-actions">
        <button class="btn primary" id="copyCode">Copy share code</button>
        <button class="btn" id="downloadCards">Download file</button>
        <span class="status" id="exportStatus"></span>
        <button class="btn" data-dlg-close>Close</button>
      </div>`);
    $("copyCode").onclick = async () => {
      const ta = $("shareCode");
      try { await navigator.clipboard.writeText(code); } catch { ta.select(); document.execCommand("copy"); }
      $("exportStatus").textContent = "Copied.";
    };
    $("downloadCards").onclick = () => {
      const blob = new Blob([JSON.stringify(exported, null, 2)], { type: "application/json" });
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `uscg-cards-${state.event.id}.json` });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      $("exportStatus").textContent = "Saved to your downloads.";
    };
  }

  function openImport() {
    openDialog(`<h2>Import cards</h2>
      <p class="note">Paste a share code from a friend, or choose a cards file. Only cards are imported.</p>
      <textarea id="importText" rows="4" placeholder="USCG1:… or the contents of uscg-cards-….json"></textarea>
      <div class="dlg-actions left"><button class="btn small" id="chooseFile">Choose file…</button><input type="file" id="importFile" accept=".json,application/json" hidden></div>
      <div id="importPreview" class="dlg-preview" aria-live="polite"></div>
      <div class="seg" id="importMode" role="group" aria-label="How to import">
        <button data-mode="add" aria-pressed="true" title="Keep your cards and add these">Add to my cards</button>
        <button data-mode="replace" aria-pressed="false" title="Replace your cards in the stages this file covers">Replace my cards</button>
      </div>
      <div class="dlg-actions">
        <button class="btn primary" id="doImport" disabled>Import</button>
        <button class="btn" data-dlg-close>Cancel</button>
      </div>`);
    let parsed = null, mode = "add";
    const preview = () => {
      parsed = S.parseCardsImport($("importText").value, state.event);
      $("doImport").disabled = !parsed.ok;
      $("importPreview").innerHTML = !$("importText").value.trim() ? "" : !parsed.ok ? `<p class="warn">${esc(parsed.error)}</p>`
        : `<p><b>${parsed.count} ${parsed.count === 1 ? "card" : "cards"}</b>: ${Object.entries(parsed.stages).map(([id, cards]) => `${esc(stageLabel(id))} (${cards.map((c) => esc(c.name)).join(", ")})`).join(" · ")}</p>` +
          (parsed.warnings.length ? `<details class="dlg-warn"><summary>${parsed.warnings.length} ${parsed.warnings.length === 1 ? "note" : "notes"}</summary><ul>${parsed.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></details>` : "");
    };
    $("importText").addEventListener("input", preview);
    $("chooseFile").onclick = () => $("importFile").click();
    $("importFile").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; $("importText").value = await f.text(); preview(); };
    $("importMode").onclick = (e) => {
      const b = e.target.closest("button[data-mode]"); if (!b) return;
      mode = b.dataset.mode;
      $("importMode").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    };
    $("doImport").onclick = () => { if (parsed && parsed.ok) applyImport(parsed, mode); };
    setTimeout(() => $("importText").focus(), 50);
  }

  function applyImport(parsed, mode) {
    const current = allStageCards(), report = [];
    for (const [stageId, incoming] of Object.entries(parsed.stages)) {
      const merged = S.mergeCards(current[stageId] || [], incoming, mode, App.MAX_CARDS);
      if (stageId === state.stage.id && state.stage.keys) {
        state.cards = S.cardsFromKeys(merged.cards, state.stage.keys);
        state.activeCard = null;
      } else {
        const saved = store.readStage(state.event.id, stageId) || {};
        store.writeStage(state.event.id, stageId, { ...saved, cards: merged.cards });
      }
      report.push(`${stageLabel(stageId)}: ${merged.added} added${merged.skipped ? `, ${merged.skipped} skipped (limit of ${App.MAX_CARDS})` : ""}`);
    }
    save();
    App.renderPickem(); App.renderScenario();
    openDialog(`<h2>Cards imported</h2><ul class="dlg-list">${report.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      <div class="dlg-actions"><button class="btn primary" data-dlg-close>Done</button></div>`);
  }

  function bindShareCards() {
    $("exportCards").addEventListener("click", openExport);
    $("importCards").addEventListener("click", openImport);
    $("cardsDialog").addEventListener("click", (e) => {
      if (e.target.closest("[data-dlg-close]") || e.target === $("cardsDialog")) closeDialog();
    });
    $("cardsDialog").addEventListener("cancel", (e) => { e.preventDefault(); closeDialog(); });
  }

  Object.assign(App, { bindShareCards, openExport, openImport });
})();
