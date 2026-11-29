/* Export and import Pick’Em cards (only cards: no results, settings or simulations). */
(() => {
  "use strict";

  const App = window.App;
  const { S, $, esc, t, th, state } = App;

  const allStageCards = () => Object.fromEntries(state.event.stages.map(({ id }) => [id, App.canonicalStageCards(id)]));
  const filled = (c) => (c.picks || c.slots.flat()).filter((k) => k != null).length;
  const stageLabel = (id) => { const st = App.resolveStage(state.event, id); return st ? App.stageName(st) : id; };
  /** Import problems, worded from the codes parseCardsImport returns. */
  const errorText = (parsed) => t("import.error." + parsed.error, parsed.values);
  const warningText = (w) => t("import.warn." + w.code, { ...w.values, stage: stageLabel(w.values.stage) });

  function openDialog(html) {
    const dlg = $("cardsDialog");
    $("cardsDialogBody").innerHTML = html;
    if (!dlg.open) dlg.showModal();
  }
  const closeDialog = () => { const dlg = $("cardsDialog"); dlg.classList.add("closing"); setTimeout(() => { dlg.classList.remove("closing"); dlg.close(); }, 180); };

  async function openExport() {
    const event = state.event;
    const exported = S.exportCards(event, allStageCards());
    const stages = Object.entries(exported.stages);
    if (!stages.length) { openDialog(`<h2>${t("export.title")}</h2><p class="note">${t("export.none")}</p><div class="dlg-actions"><button class="btn" data-dlg-close>${t("common.close")}</button></div>`); return; }
    openDialog(`<h2>${t("export.title")}</h2>
      <p class="note">${t("export.note")}</p>
      <ul class="dlg-list">${stages.map(([id, cards]) => `<li><b>${esc(stageLabel(id))}</b> ${cards.map((c) => `${esc(c.name)} <span class="muted">${filled(c)}/${c.picks ? 7 : 10}</span>`).join(" · ")}</li>`).join("")}</ul>
      <label class="field">${t("export.codeLabel")}<textarea id="shareCode" readonly rows="3"></textarea></label>
      <div class="dlg-actions">
        <button class="btn primary" id="copyCode" disabled>${t("export.copy")}</button>
        <button class="btn" id="downloadCards">${t("export.download")}</button>
        <span class="status" id="exportStatus"></span>
        <button class="btn" data-dlg-close>${t("common.close")}</button>
      </div>`);
    const ta = $("shareCode"), copy = $("copyCode"), status = $("exportStatus");
    status.textContent = t("common.waiting");
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(ta.value); } catch { ta.select(); document.execCommand("copy"); }
      status.textContent = t("export.copied");
    };
    $("downloadCards").onclick = () => {
      const blob = new Blob([JSON.stringify(exported, null, 2)], { type: "application/json" });
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `uscg-cards-${exported.event}.json` });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      status.textContent = t("export.saved");
    };
    const code = await S.toShareCode(exported, event);
    if (ta.isConnected) { ta.value = code; copy.disabled = false; status.textContent = ""; }
  }

  function openImport() {
    openDialog(`<h2>${t("import.title")}</h2>
      <p class="note">${t("import.note")}</p>
      <textarea id="importText" rows="4" placeholder="${t("import.placeholder")}"></textarea>
      <div class="dlg-actions left"><button class="btn small" id="chooseFile">${t("import.chooseFile")}</button><input type="file" id="importFile" accept=".json,application/json" hidden></div>
      <div id="importPreview" class="dlg-preview" aria-live="polite"></div>
      <div class="seg" id="importMode" role="group" aria-label="${t("import.modeLabel")}">
        <button data-mode="add" aria-pressed="true" title="${t("import.addTitle")}">${t("import.add")}</button>
        <button data-mode="replace" aria-pressed="false" title="${t("import.replaceTitle")}">${t("import.replace")}</button>
      </div>
      <div class="dlg-actions">
        <button class="btn primary" id="doImport" disabled>${t("picks.import")}</button>
        <button class="btn" data-dlg-close>${t("common.cancel")}</button>
      </div>`);
    const input = $("importText"), apply = $("doImport"), output = $("importPreview"), event = state.event;
    let parsed = null, mode = "add", revision = 0;
    const preview = async () => {
      const current = ++revision, text = input.value;
      parsed = null;
      apply.disabled = true;
      output.textContent = "";
      const result = await S.parseCardsImport(text, event);
      if (revision !== current || !input.isConnected || event !== state.event) return;
      parsed = result;
      apply.disabled = !parsed.ok;
      output.innerHTML = !text.trim() ? "" : !parsed.ok ? `<p class="warn">${esc(errorText(parsed))}</p>`
        : `<p><b>${t("import.count", { n: parsed.count })}</b>: ${Object.entries(parsed.stages).map(([id, cards]) => `${esc(stageLabel(id))} (${cards.map((c) => esc(c.name)).join(", ")})`).join(" · ")}</p>` +
          (parsed.warnings.length ? `<details class="dlg-warn"><summary>${t("import.notes", { n: parsed.warnings.length })}</summary><ul>${parsed.warnings.map((w) => `<li>${esc(warningText(w))}</li>`).join("")}</ul></details>` : "");
    };
    input.addEventListener("input", preview);
    $("chooseFile").onclick = () => $("importFile").click();
    $("importFile").onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const current = ++revision;
      parsed = null;
      apply.disabled = true;
      let text;
      try { text = await f.text(); } catch { text = "?"; }
      if (revision !== current || !input.isConnected) return;
      input.value = text;
      preview();
    };
    $("importMode").onclick = (e) => {
      const b = e.target.closest("button[data-mode]"); if (!b) return;
      mode = b.dataset.mode;
      $("importMode").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    };
    apply.onclick = () => { if (parsed?.ok && event === state.event) applyImport(parsed, mode); };
    setTimeout(() => input.focus(), 50);
  }

  function applyImport(parsed, mode) {
    const entries = {}, report = [];
    for (const [stageId, incoming] of Object.entries(parsed.stages)) {
      const merged = S.mergeCards(App.canonicalStageCards(stageId), incoming, mode, App.MAX_CARDS);
      entries[stageId] = merged.cards;
      report.push(th("import.added", { stage: stageLabel(stageId), n: merged.added }) +
        (merged.skipped ? th("import.skipped", { n: merged.skipped, max: App.MAX_CARDS }) : ""));
    }
    App.installStageCards(entries);
    openDialog(`<h2>${t("import.doneTitle")}</h2><ul class="dlg-list">${report.map((r) => `<li>${r}</li>`).join("")}</ul>
      <div class="dlg-actions"><button class="btn primary" data-dlg-close>${t("common.done")}</button></div>`);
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
