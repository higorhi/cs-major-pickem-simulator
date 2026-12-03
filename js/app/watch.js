/* Per-card disclosure for Swiss match forecasts and outcome explanations. */
(() => {
  "use strict";
  const App = window.App;
  const { $, S, state, t, esc, pct } = App;
  const cards = $("cards"), cache = new Map();
  let selected, job, returnFocus;

  function cardMarkup(card, index, tracking) {
    if ((!tracking || !S.isCardValid(card.slots)) && App.hypothesis.current("picks")?.card !== card) return "";
    return `<details class="watch-details" name="watch-details" data-picks-image-exclude data-watch-card="${index}">
      <summary aria-label="${esc(t("watch.cardLabel", { card: card.name }))}">${esc(t("watch.title"))}</summary>
      <div class="watch-body">
        <p class="watch-status" role="status"></p>
        <div class="watch-rows"></div>
        <div class="watch-proof"></div>
      </div>
    </details>`;
  }

  function detailsFor(card) {
    return cards.querySelector(`[data-watch-card="${state.cards.indexOf(card)}"]`);
  }

  function markup(node, html) {
    if (node.dataset.markup === html) return;
    node.innerHTML = html;
    node.dataset.markup = html;
  }

  function proofMarkup(result, inputs) {
    if (!result) return "";
    const H = App.hypothesis;
    const view = { ...inputs, result, page: "picks" };
    return `<h3 class="watch-proof-heading" tabindex="-1">${esc(t("hypothesis.shortcutBoth"))}</h3>
      <div class="hypothesis-directions">${["hit", "miss"].map((direction) => `
        <section class="hypothesis-direction ${direction}"><h4 tabindex="-1" data-watch-proof="${direction}">${esc(H.sectionLabel(direction))}</h4>
          <div class="hypothesis-proof">${H.proofHTML(view, direction)}</div>
          ${H.requirementsHTML(view, direction)}
          ${result.examples[direction] ? `<div class="hypothesis-score">${H.exampleHTML(view, direction)}</div>
            <button class="btn small" type="button" data-watch-example="${direction}">${esc(t("hypothesis.show"))}</button>`
            : `<p>${esc(H.statusText(view, direction) || t("hypothesis.noCondition"))}</p>`}
        </section>`).join("")}</div>`;
  }

  function rowMarkup(matches, result, target) {
    return matches.map(({ a, b, key, chances, gap }) => {
      const formatted = chances.map((value) => value == null ? "—" : pct(value));
      const visibleGap = gap != null && pct(gap) !== pct(0);
      const helpful = gap != null && formatted[0] !== formatted[1] ? (chances[0] > chances[1] ? a : b) : null;
      const extra = gap == null ? t("watch.unavailable") : visibleGap
        ? t("watch.gap", { n: App.fmtNum(gap * 100, 1) })
        : gap > 0 ? t("watch.smallGap") : t("watch.tie");
      const outcome = (team, i) => {
        const name = state.teams[team].name;
        const guarantee = ["hit", "miss"].find((direction) => result?.conditions[direction].some(
          (condition) => condition.length === 1 && condition[0].key === key && condition[0].winner === team));
        const verdict = guarantee === "hit" ? t("watch.hit") : guarantee === "miss" ? t("watch.miss")
          : helpful === team ? t("watch.helps") : "";
        return `<button class="watch-outcome ${helpful === team ? "watch-favored" : ""}" type="button"
          style="--chance:${(chances[i] ?? 0) * 100}%" data-watch-match="${key}" data-watch-team="${team}"
          aria-label="${esc(t("watch.exploreTeam", { team: name, chance: formatted[i], n: target }))}">
          <span class="watch-condition">${t("watch.ifWins", { team: App.teamChip(team) })}</span>
          <span class="watch-card-chance">
            <b class="num watch-value">${esc(formatted[i])}</b>
            <span>${esc(t("watch.cardChance"))}</span>
          </span>
          <span class="watch-meter" aria-hidden="true"></span>
          ${verdict ? `<span class="watch-verdict ${guarantee || "hit"}">${esc(verdict)}</span>` : ""}
        </button>`;
      };
      return `<section class="watch-fixture" aria-label="${esc(t("watch.matchup", { a: state.teams[a].name, b: state.teams[b].name }))}">
        ${outcome(a, 0)}
        <span class="watch-meta" title="${esc(extra)}"><b>${esc(t("watch.versus"))}</b>
          <span>${gap != null && visibleGap ? esc(t("watch.gapShort", { n: App.fmtNum(gap * 100, 1) })) : ""}</span></span>
        ${outcome(b, 1)}
      </section>`;
    }).join("");
  }

  function updateForecast(inputs) {
    const key = JSON.stringify([App.sweepKey(inputs.fixed), inputs.key, state.many.view]);
    if (job?.key === key && job.card === selected) return;
    const saved = cache.get(key);
    const active = job = { key, card: selected, inputsKey: inputs.key, matches: saved };
    if (saved) return;
    const weights = state.many.view === "avg" ? App.SWEEP : [App.SWEEP[state.many.view]];
    const models = weights.map((vrsWeight) => S.buildModel(state.teams, { ...state.settings, vrsWeight }, state.adjusts).prob);
    const count = Math.min(state.many.count, models.length > 1 ? 512 : 2048);
    const search = S.swissWatchForecast({ ...inputs, models, count, seed: state.many.seed });
    const step = () => {
      if (job !== active || !detailsFor(active.card)?.open) return;
      try {
        const deadline = performance.now() + 6;
        do {
          const next = search.next();
          if (next.done) {
            active.matches = next.value;
            cache.set(key, next.value);
            if (cache.size > 12) cache.delete(cache.keys().next().value);
            render();
            return;
          }
        } while (performance.now() < deadline);
        setTimeout(step, 0);
      } catch (error) {
        console.error(error);
        active.failed = true;
        render();
      }
    };
    setTimeout(step, 0);
  }

  function render() {
    const details = detailsFor(selected);
    if (App.currentPage() !== "picks" || !details) {
      if (details) details.open = false;
      selected = job = null;
      return;
    }
    details.open = true;
    const explanation = App.hypothesis.current("picks");
    const inputs = App.hypothesis.snapshot(selected);
    const result = inputs && (explanation?.card === selected ? explanation.result : App.hypothesis.ticketResult(selected));
    const rows = details.querySelector(".watch-rows");
    const proof = details.querySelector(".watch-proof");
    const status = details.querySelector(".watch-status");
    markup(proof, proofMarkup(result, inputs));

    let message = "";
    if (!inputs) message = "watch.settled";
    else if (!App.modelReady()) message = "watch.unavailable";
    else updateForecast(inputs);
    if (message) job = null;
    else if (job?.failed) message = "watch.unavailable";
    else if (!job?.matches) message = "watch.loading";
    else if (!job.matches.length) message = "watch.empty";
    const label = message ? t(message) : t("watch.estimates", {
      n: inputs.target, round: t("tracking.roundShort", { n: job.matches[0].round }),
    });
    if (status.textContent !== label) status.textContent = label;

    const focused = document.activeElement;
    const focusData = rows.contains(focused) && focused.dataset.watchMatch ? focused.dataset : null;
    markup(rows, job?.matches ? rowMarkup(job.matches, result, inputs.target) : "");
    if (focusData && !focused.isConnected) {
      (winnerButton(details, focusData.watchMatch, focusData.watchTeam) ?? details.querySelector("summary")).focus();
    }
  }

  function winnerButton(details, key, team) {
    return details.querySelector(`[data-watch-match="${key}"][data-watch-team="${team}"]`);
  }

  function open(card, { direction, restore } = {}) {
    const details = detailsFor(card);
    if (!details) return;
    selected = card;
    if (!restore) returnFocus = null;
    render();
    const returning = restore && returnFocus;
    const focus = returning?.key ? winnerButton(details, returning.key, returning.team)
      : returning?.direction ? details.querySelector(`[data-watch-example="${returning.direction}"]`) : null;
    const section = direction === "both" ? details.querySelector(".watch-proof-heading")
      : direction ? details.querySelector(`[data-watch-proof="${direction}"]`) : null;
    (focus ?? section ?? details.querySelector("summary")).focus();
  }

  cards.addEventListener("toggle", (event) => {
    const details = event.target;
    if (!details.matches("[data-watch-card]") || !details.isConnected || App.currentPage() !== "picks") return;
    const card = state.cards[+details.dataset.watchCard];
    if (details.open && selected !== card) {
      selected = card;
      returnFocus = null;
      render();
    } else if (!details.open && selected === card) {
      selected = job = null;
      if (App.hypothesis.current("picks")) App.hypothesis.close();
    }
  }, true);

  cards.addEventListener("click", (event) => {
    const button = event.target.closest("[data-watch-match], [data-watch-example]");
    if (!button) return;
    const card = state.cards[+button.closest("[data-watch-card]").dataset.watchCard];
    if (card !== selected) return;
    const { watchMatch: key, watchTeam: team, watchExample: direction } = button.dataset;
    if (key) {
      const fixture = job?.matches?.find((match) => match.key === key);
      if (!fixture) return;
      returnFocus = { key, team };
      App.hypothesis.openWinner(card, { ...fixture, winner: +team }, job.inputsKey);
    } else {
      const explanation = App.hypothesis.current("picks");
      const result = explanation?.card === card ? explanation.result : App.hypothesis.ticketResult(card);
      returnFocus = { direction };
      App.hypothesis.openTicketExample(card, direction, result);
    }
  });

  App.watch = { cardMarkup, render, open };
})();
