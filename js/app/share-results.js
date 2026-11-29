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

  function openExport() {
    const data = App.exportSavedMatchResults();
    const stages = Object.entries(data.stages);
    if (!stages.length) {
      openDialog("resultsShare.export", `<p class="note">${th("resultsShare.none")}</p><div class="dlg-actions">${closeButton()}</div>`);
      return;
    }
    openDialog("resultsShare.export", `<p class="note">${th("resultsShare.exportNote", { event: state.event.name })}</p>
      <ul class="dlg-list">${stages.map(([id, rows]) => `<li>${th("resultsShare.exportStage", { stage: stageLabel(state.event, id), n: rows.length })}</li>`).join("")}</ul>
      <div class="dlg-actions"><button type="button" class="btn primary" id="downloadMatchResults">${th("resultsShare.download")}</button>${closeButton()}</div>`);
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
      <div class="dlg-actions left"><button type="button" class="btn" id="chooseMatchResults">${th("import.chooseFile")}</button>
        <input type="file" id="matchResultsFile" accept=".json,application/json" hidden></div>
      <div id="matchResultsPreview" class="dlg-preview results-share-preview" aria-live="polite"></div>
      <div class="dlg-actions"><button type="button" class="btn primary" id="applyMatchResults" disabled>${th("resultsShare.apply")}</button>${closeButton("common.cancel")}</div>`);
    const file = $("matchResultsFile"), apply = $("applyMatchResults"), preview = $("matchResultsPreview");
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
    $("chooseMatchResults").onclick = () => file.click();
    file.onchange = async () => {
      const picked = file.files[0];
      if (!picked) return;
      const id = ++readId;
      apply.disabled = true;
      incoming = null;
      preview.textContent = "";
      let parsed;
      try { parsed = S.parseMatchResults(await picked.text(), event); }
      catch { parsed = { ok: false, error: "unreadable" }; }
      if (id !== readId || !file.isConnected || !$("resultsShareDialog").open) return;
      if (event !== state.event) return showError("eventChanged");
      if (!parsed.ok) return showError(parsed.error, parsed.values);
      incoming = parsed.stages;
      showPreview(App.previewMatchResults(event, incoming));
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
