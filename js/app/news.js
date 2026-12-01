/* Build history and the per-browser update notice. */
(() => {
  "use strict";

  const isVisibleCommit = ({ parents }) => parents.length < 2;

  function unseenCommits({ head, commits }, previous) {
    if (!head || previous?.head === head || previous?.included?.includes(head)) return [];
    const byId = new Map(commits.map((commit) => [commit.id, commit]));
    if (!byId.has(previous?.head)) return commits.filter(isVisibleCommit).slice(0, 1);
    const seen = new Set();
    const pending = [previous.head];
    while (pending.length) {
      const id = pending.pop();
      const commit = byId.get(id);
      if (!commit || seen.has(id)) continue;
      seen.add(id);
      pending.push(...commit.parents);
    }
    return commits.filter(({ id }) => !seen.has(id));
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { unseenCommits, isVisibleCommit };
    return;
  }

  const App = window.App;
  const { $, t, fmtDate } = App;
  const storageKey = "major-sim:seen-build";
  const history = JSON.parse($("releaseHistoryData").textContent || '{"commits":[]}');

  function previousBuild() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey) || "null");
      return typeof data?.head === "string" && Array.isArray(data.included) ? data : null;
    } catch { return null; }
  }

  function rememberBuild() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        head: history.head, included: history.commits.map(({ id }) => id),
      }));
    } catch { /* The page and notice still work without persistent storage. */ }
  }

  function renderReleaseHistory() {
    const list = $("newsHistory");
    const open = new Set([...list.querySelectorAll("details[open]")].map(({ dataset }) => dataset.commit));
    list.replaceChildren(...history.commits.filter(isVisibleCommit).map(({ id, date, subject, body }) => {
      const row = document.createElement("li");
      const hasBody = !!body.trim();
      const header = document.createElement(hasBody ? "summary" : "div");
      header.className = "news-commit-row";
      const title = document.createElement("span");
      title.className = "news-commit-title";
      title.textContent = subject || t("news.untitled");
      const meta = document.createElement("span");
      meta.className = "note news-commit-meta";
      const time = document.createElement("time");
      time.dateTime = date;
      time.textContent = fmtDate(date.slice(0, 10));
      const sha = document.createElement("code");
      sha.textContent = id.slice(0, 7);
      meta.append(time, sha);
      header.append(title, meta);
      if (hasBody) {
        const details = document.createElement("details");
        details.dataset.commit = id;
        details.open = open.has(id);
        const text = document.createElement("p");
        text.className = "news-commit-body";
        text.textContent = body;
        details.append(header, text);
        row.append(details);
      } else {
        row.append(header);
      }
      return row;
    }));
    $("newsBuild").textContent = history.head ? t("news.build", { sha: history.head.slice(0, 7) }) : "";
    $("newsUnavailable").hidden = !!history.head;
  }

  function showReleaseHistory(open) {
    const page = $("newsPage");
    if (page.hidden === !open) return;
    const restoreFocus = page.contains(document.activeElement);
    page.hidden = !open;
    $("simulatorShell").hidden = open;
    if (!open) {
      if (restoreFocus) $("appMenu").querySelector("button").focus({ preventScroll: true });
      return;
    }
    $("newsBack").href = `#${App.state.event.id}/${App.state.stage.id}/${App.currentPage()}`;
    $("newsNotice").hidden = true;
    renderReleaseHistory();
    $("newsTitle").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function bindReleaseHistory() {
    const notice = $("newsNotice");
    const menuButton = $("appMenu").querySelector("button");
    $("appMenuItems").querySelector("a").addEventListener("click", () => menuButton.click());
    $("dismissNews").addEventListener("click", () => {
      notice.hidden = true;
      menuButton.focus({ preventScroll: true });
    });

    const added = unseenCommits(history, previousBuild());
    if (!added.length) return;
    rememberBuild();
    const visible = added.filter(isVisibleCommit);
    if (!visible.length) return;
    $("newsNoticeCommits").replaceChildren(...visible.map(({ subject }) => {
      const item = document.createElement("li");
      item.textContent = subject || t("news.untitled");
      return item;
    }));
    notice.hidden = !$("newsPage").hidden;
  }

  Object.assign(App, { bindReleaseHistory, showReleaseHistory, renderReleaseHistory });
})();
