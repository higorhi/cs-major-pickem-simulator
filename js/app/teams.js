/* Teams: published event editions and rosters, with a read-only join to the selected stage model. */
(() => {
  "use strict";

  const App = window.App;
  const { $, S, I18N, state, esc, t, th, fmtInt } = App;
  const systems = ["vrs", "hltv"];
  const openTeams = new Set();
  let event, all = false, sort = "vrs";

  const unavailable = () => `<span aria-hidden="true">—</span><span class="teams-sr">${th("common.na")}</span>`;
  const sourceLink = ({ label, url }) => /^https?:\/\//i.test(url)
    ? `<a href="${esc(url)}">${esc(label)}</a>` : esc(label);
  const sources = (items) => `<ul class="team-sources">${items.map((source) => `<li>${sourceLink(source)}</li>`).join("")}</ul>`;

  function lineup({ players, sources: citations }) {
    return `<ul class="team-players">${players.map(({ name, standIn, replaces }) =>
      `<li>${esc(name)}${standIn ? ` <span class="note">(${replaces ? th("teams.replaces", { player: replaces }) : th("teams.standIn")})</span>` : ""}</li>`
    ).join("")}</ul>${sources(citations)}`;
  }

  function rosterHTML(roster, date) {
    if (!roster) return `<p class="note">${th("teams.rosterUnknown")}</p>`;
    return `<p class="note">${th("teams.rosterDate", { date: date(roster.asOf) })}</p>${lineup(roster)}` +
      (roster.corrections || []).map((correction) => {
        const { stage, asOf } = correction;
        const scopedStage = stage && I18N.pick(event.stages.find((s) => s.id === stage)?.label ?? stage);
        const heading = scopedStage
          ? th("teams.correctionStage", { stage: scopedStage, date: date(asOf) })
          : th("teams.correction", { date: date(asOf) });
        return `<h4>${heading}</h4>${lineup(correction)}`;
      }).join("");
  }

  function teamTile(row, date, points) {
    const { key, logo, name, roster } = row;
    const open = openTeams.has(key);
    const id = `team-detail-${encodeURIComponent(key)}`;
    const initials = esc(name.slice(0, 2).toUpperCase());
    const value = (score) => score == null ? unavailable() : points(score);
    return `<li class="team-tile" data-team-key="${esc(key)}">
      <button type="button" class="team-disclosure" aria-expanded="${open}" aria-controls="${id}"
        aria-label="${th("teams.details", { team: name })}" aria-describedby="${id}-ranks">
        <span class="team-tile-art" aria-hidden="true">
          ${logo ? `<img class="logo" src="${esc(logo)}" alt="" decoding="async" draggable="false" referrerpolicy="no-referrer">` : ""}
          <span class="mono${logo ? "" : " show"}">${initials}</span>
          <span class="team-tile-preview"><strong>${esc(name)}</strong>${roster ? roster.players.map(({ name }) => `<span>${esc(name)}</span>`).join("") : th("teams.rosterUnknown")}</span>
        </span>
        <span class="team-tile-name">${esc(name)} <span class="caret" aria-hidden="true">⌄</span></span>
        <span class="team-tile-ranks" id="${id}-ranks">${systems.map((system) => {
          const { rank } = row[system];
          return `<span>${system.toUpperCase()} <span class="teams-sr">${th("teams.rank")} </span><strong class="num team-rank">${rank == null ? unavailable() : `#${fmtInt(rank)}`}</strong></span>`;
        }).join("")}</span>
      </button>
      <div id="${id}" class="team-details"${open ? "" : " hidden"}>
        <dl class="team-metrics">${systems.map((system) => `<div><dt>${system.toUpperCase()} · ${th("teams.points")}</dt><dd class="num team-points">${value(row[system].points)}</dd></div>`).join("")}</dl>
        <h3>${th("teams.roster")}</h3>${rosterHTML(roster, date)}
        <section class="team-strength" hidden>
          <h3>${th("teams.strength", { stage: state.stage.label })}</h3>
          <p class="note">${th("teams.strengthNote")}</p>
          <dl class="team-metrics">
            <div><dt>${th("common.vrsOnly")}</dt><dd class="num" data-signal="vrs"></dd></div>
            <div><dt>${th("common.hltvOnly")}</dt><dd class="num" data-signal="hltv"></dd></div>
          </dl>
        </section>
      </div>
    </li>`;
  }

  function updateTeamStrengths() {
    const model = state.model;
    const stageIndex = new Map(model ? state.teams.map(({ key }, i) => [key, i]) : []);
    for (const group of $("teamGrid").children) {
      const strength = group.querySelector(".team-strength");
      const i = stageIndex.get(group.dataset.teamKey);
      strength.hidden = i == null;
      if (strength.hidden || group.querySelector(".team-details").hidden) continue;
      const format = (nats) => {
        const elo = Math.round(S.natsToElo(nats[i]));
        return elo > 0 ? `+${fmtInt(elo)}` : fmtInt(elo === 0 ? 0 : elo);
      };
      strength.querySelector('[data-signal="vrs"]').textContent = format(model.vrsNats);
      strength.querySelector('[data-signal="hltv"]').textContent = format(model.hltvNats);
    }
  }

  function renderTeams({ keepView = false } = {}) {
    if (event !== state.event) {
      event = state.event;
      all = false;
      sort = "vrs";
      openTeams.clear();
    }
    $("teamsScope").value = all ? "all" : "stage";
    $("teamsSort").value = sort;
    const { keys, label: stage } = state.stage;
    const { editions, rows, pending } = S.majorTeamDirectory(event, keys, { all, sort });
    const dateFormat = new Intl.DateTimeFormat(I18N.getLocale(), { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
    const date = (iso) => dateFormat.format(new Date(iso + "T12:00:00Z"));
    const points = new Intl.NumberFormat(I18N.getLocale(), { maximumFractionDigits: 20 }).format;
    const grid = $("teamGrid");
    const visible = !$("tab-teams").hidden;
    const focused = document.activeElement;
    const focusedGroup = visible && grid.contains(focused) ? focused.closest(".team-tile") : null;
    const controlIndex = focusedGroup ? [...focusedGroup.querySelectorAll("button, a")].indexOf(focused) : -1;
    const anchor = keepView && visible ? focusedGroup || [...grid.children].find((tile) => tile.getBoundingClientRect().bottom > 0) : null;
    const anchorTop = anchor?.getBoundingClientRect().top;

    $("teamsEditions").innerHTML = systems.map((key) => {
      const edition = editions[key], system = key.toUpperCase();
      return `<li>${edition
        ? `${th("teams.edition", { system, date: date(edition.asOf) })} · ${sourceLink(edition.source)}`
        : th("teams.editionUnknown", { system })}</li>`;
    }).join("");
    const empty = $("teamsEmpty");
    empty.hidden = !!rows.length;
    empty.textContent = pending ? t("teams.pending", { stage }) : rows.length ? "" : t("teams.empty");
    grid.hidden = !rows.length;
    grid.innerHTML = rows.map((row) => teamTile(row, date, points)).join("");
    updateTeamStrengths();

    const groupFor = (key) => [...grid.children].find((group) => group.dataset.teamKey === key);
    if (focusedGroup) {
      const target = groupFor(focusedGroup.dataset.teamKey)?.querySelectorAll("button, a")[controlIndex];
      (target || $("teamsScope")).focus({ preventScroll: true });
    }
    const newAnchor = anchor && groupFor(anchor.dataset.teamKey);
    if (newAnchor) window.scrollBy({ top: newAnchor.getBoundingClientRect().top - anchorTop, behavior: "instant" });
  }

  function bindTeams() {
    $("teamsScope").addEventListener("change", (e) => { all = e.target.value === "all"; renderTeams(); });
    $("teamsSort").addEventListener("change", (e) => { sort = e.target.value === "hltv" ? "hltv" : "vrs"; renderTeams(); });
    $("teamGrid").addEventListener("click", (e) => {
      const button = e.target.closest(".team-disclosure");
      if (!button) return;
      const key = button.closest(".team-tile").dataset.teamKey;
      const open = !openTeams.has(key);
      if (open) openTeams.add(key); else openTeams.delete(key);
      button.setAttribute("aria-expanded", String(open));
      $(button.getAttribute("aria-controls")).hidden = !open;
      if (open) updateTeamStrengths();
    });
  }

  Object.assign(App, { bindTeams, renderTeams, updateTeamStrengths });
})();
