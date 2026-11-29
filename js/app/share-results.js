/* Offline import/export of locally saved real match results. */
(() => {
  "use strict";

  const App = window.App;
  const { S, $, esc, th, state } = App;
  const text = (key, values) => th(`resultsShare.${key}`, values);
  const stageLabel = (event, id) => App.stageName(event.stages.find((stage) => stage.id === id));
  const closeButton = (key = "common.close") => `<button type="button" class="btn" data-results-share-close>${th(key)}</button>`;

  function openDialog(title, content) {
    $("resultsShareBody").innerHTML = `<h2 id="resultsShareTitle">${th(title)}</h2>${content}`;
    const dialog = $("resultsShareDialog");
    if (!dialog.open) dialog.showModal();
  }

  async function openExport() {
    const event = state.event, data = App.exportSavedMatchResults();
    const stages = Object.entries(data.stages);
    if (!stages.length) {
      openDialog("resultsShare.export", `<p class="note">${th("resultsShare.none")}</p><div class="dlg-actions">${closeButton()}</div>`);
      return;
    }
    openDialog("resultsShare.export", `<p class="note">${th("resultsShare.exportNote", { event: event.name })}</p>
      <ul class="dlg-list">${stages.map(([id, rows]) => `<li>${th("resultsShare.exportStage", { stage: stageLabel(event, id), n: rows.length })}</li>`).join("")}</ul>
      <label class="field">${th("resultsShare.codeLabel")}<textarea id="matchResultsCode" readonly rows="3"></textarea></label>
      <div class="dlg-actions"><button type="button" class="btn primary" id="copyMatchResults" disabled>${th("export.copy")}</button>
        <button type="button" class="btn" id="downloadMatchResults">${th("resultsShare.download")}</button>${closeButton()}</div>
      <p class="note" id="matchResultsCopyStatus" role="status">${th("common.waiting")}</p>`);
    const field = $("matchResultsCode"), copy = $("copyMatchResults"), status = $("matchResultsCopyStatus");
    copy.onclick = async () => {
      let copied = false;
      try { await navigator.clipboard.writeText(field.value); copied = true; }
      catch {
        if (!field.isConnected || !$("resultsShareDialog").open) return;
        field.select();
        try { copied = document.execCommand("copy"); } catch { /* The selected text can still be copied manually. */ }
      }
      status.innerHTML = copied ? th("export.copied") : th("resultsShare.copyManually");
    };
    $("downloadMatchResults").onclick = () => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const link = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(blob), download: `uscg-results-${data.event}.json`,
      });
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
    let code;
    try { code = await S.toMatchResultsCode(data, event); } catch { /* The file is still available. */ }
    if (!field.isConnected) return;
    field.value = code || "";
    copy.disabled = !code;
    status.innerHTML = code ? "" : th("resultsShare.codeUnavailable");
  }

  function showDone(event, outcomes) {
    const message = outcomes.size ? `<ul class="dlg-list">${[...outcomes].map(([id, status]) =>
      `<li${status !== "saved" ? ' class="warn"' : ""}>${text(status, { stage: stageLabel(event, id) })}</li>`).join("")}</ul>`
      : `<p class="note">${th("resultsShare.noChanges")}</p>`;
    openDialog("resultsShare.done", `${message}<div class="dlg-actions">${closeButton("common.done")}</div>`);
    $("resultsShareBody").querySelector("[data-results-share-close]").focus();
  }

  function openImport() {
    const event = state.event;
    openDialog("resultsShare.import", `<p class="note">${th("resultsShare.importNote", { event: event.name })}</p>
      <label class="field">${th("resultsShare.codeLabel")}<textarea id="matchResultsInput" rows="3" spellcheck="false" autocapitalize="off"></textarea></label>
      <div class="dlg-actions left"><button type="button" class="btn" id="chooseMatchResults">${th("import.chooseFile")}</button>
        <input type="file" id="matchResultsFile" accept=".json,application/json" hidden></div>
      <div id="matchResultsPreview" class="dlg-preview results-share-preview" aria-live="polite"></div>
      <div class="dlg-actions"><button type="button" class="btn primary" id="applyMatchResults" disabled>${th("resultsShare.apply")}</button>${closeButton("common.cancel")}</div>`);
    const file = $("matchResultsFile"), input = $("matchResultsInput"), apply = $("applyMatchResults"), preview = $("matchResultsPreview");
    let readId = 0, incoming, revision;
    function showError(error, values) {
      apply.disabled = true;
      preview.innerHTML = `<p class="warn">${text(error, values)}</p>`;
    }
    function showPreview(plan, changed = false) {
      revision = plan.revision;
      apply.disabled = false;
      preview.innerHTML = `${changed ? `<p class="warn">${th("resultsShare.previewChanged")}</p>` : ""}<ul class="dlg-list">${plan.report.map(({ id, ...counts }) =>
        `<li><b>${esc(stageLabel(event, id))}</b>: ${th("resultsShare.previewStage", counts)}</li>`).join("")}</ul>
                ${plan.report.some(({ inactive }) => inactive) ? `<p class="note">${th("resultsShare.inactiveNote")}</p>` : ""}`;
    }
    async function readPreview(read, allowEmpty = false) {
      const id = ++readId;
      apply.disabled = true;
      incoming = null;
      preview.textContent = "";
      let parsed;
      try {
        const raw = await read();
        if (allowEmpty && !raw.trim()) return;
        parsed = await S.parseMatchResultsImport(raw, event);
      } catch { parsed = { ok: false, error: "unreadable" }; }
      if (id !== readId || !file.isConnected || !$("resultsShareDialog").open) return;
      if (event !== state.event) return showError("eventChanged");
      if (!parsed.ok) return showError(parsed.error, parsed.values);
      incoming = parsed.stages;
      showPreview(App.previewMatchResults(event, incoming));
    }
    input.oninput = () => { file.value = ""; readPreview(() => input.value, true); };
    $("chooseMatchResults").onclick = () => file.click();
    file.onchange = () => {
      const picked = file.files[0];
      if (!picked) return;
      input.value = "";
      readPreview(() => picked.text());
    };
    apply.onclick = () => {
      if (!incoming) return;
      const result = App.importMatchResults(event, incoming, revision);
      if (result.status === "previewChanged") showPreview(result.plan, true);
      else if (result.status === "done") showDone(event, result.outcomes);
      else showError(result.status);
    };
  }

  App.bindShareResults = () => {
    $("exportMatchResults").addEventListener("click", openExport);
    $("importMatchResults").addEventListener("click", openImport);
    const dialog = $("resultsShareDialog");
    dialog.addEventListener("click", (e) => {
      if (e.target.closest("[data-results-share-close]")) dialog.close();
    });
  };
})();
