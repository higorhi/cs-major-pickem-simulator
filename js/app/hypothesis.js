/* Shared, ephemeral Swiss hypothesis session for the ticket and Bracket. */
(() => {
  "use strict";
  const App = window.App;
  const { S, state, $, t, th, esc, pct, fmtInt } = App;
  const directions = ["hit", "miss"];
  let session = null;
  const ticketResults = new WeakMap(), ticketChecks = new Map();
  let checkTimer = null;

  function snapshot(card) {
    const stage = state.stage;
    if (stage?.type !== "swiss" || !App.simulatable(stage) || !state.cards.includes(card) || !S.isCardValid(card.slots)) return null;
    const context = S.trackingEndpoints({ range: App.timelineRange(), point: App.viewingPoint(), completed: App.completeRounds(),
      replay: state.replay, results: state.results });
    const fixed = context.destination;
    if (fixed.size >= stage.totalMatches) return null;
    const picks = S.pickDecisions(card, fixed).flat();
    const correct = picks.filter((pick) => pick.status === "correct").length;
    const open = picks.filter((pick) => pick.status === "open").length;
    if (correct >= state.target || correct + open < state.target) return null;
    return { context, fixed, target: state.target, slots: card.slots.map((slot) => [...slot]), n: state.teams.length, series: stage.series,
      key: JSON.stringify([state.event.id, stage.id, stage.keys, stage.series, state.replay, context.baseRound, context.endRound,
        [...fixed].sort(), card.slots, state.target]) };
  }

  const canExplore = (card) => !!snapshot(card);
  const extremeForecast = (probability) => Number.isFinite(probability) && (probability > 0.8 || probability < 0.2);

  function checkTicket(card, probability) {
    const inputs = extremeForecast(probability) ? snapshot(card) : null;
    if (!inputs) { ticketChecks.delete(card); return null; }
    const cached = ticketResults.get(card);
    if (cached?.key === inputs.key) return cached.result;
    if (ticketChecks.get(card)?.key !== inputs.key) ticketChecks.set(card, inputs);
    if (checkTimer == null) checkTimer = setTimeout(checkNextTicket, 0);
    return null;
  }

  // One small slice at a time, shared by all tickets. Results never depend on the forecast or draft.
  function checkNextTicket() {
    checkTimer = null;
    if (App.currentPage() !== "picks" || !App.simulatable(state.stage) || App.cardModeNow() !== "tracking") {
      ticketChecks.clear();
      return;
    }
    const [card, job] = ticketChecks.entries().next().value ?? [];
    if (!job) return;
    if (snapshot(card)?.key !== job.key) ticketChecks.delete(card);
    else {
      try {
        job.search ??= S.createSwissHypothesis({ ...job, directions });
        const deadline = performance.now() + 5;
        do {
          if (job.search.step()) {
            ticketResults.set(card, { key: job.key, result: job.search.result });
            ticketChecks.delete(card);
            paint("picks");
            break;
          }
        } while (performance.now() < deadline);
      } catch (error) {
        ticketResults.set(card, { key: job.key, result: null });
        ticketChecks.delete(card);
        console.error(error);
      }
    }
    if (ticketChecks.size && checkTimer == null) checkTimer = setTimeout(checkNextTicket, 0);
  }


  function current(page) {
    if (session?.page !== page || App.currentPage() !== page) return null;
    if (snapshot(session.card)?.key !== session.key || (page === "picks" && App.cardModeNow() !== session.ticketMode)) {
      session = null;
    }
    return session;
  }

  function paint(page) {
    if (page === "bracket") App.renderBracketHypothesis();
    else if (page === "picks" && App.simulatable(state.stage)) App.renderPickem();
  }

  function navigate(page) {
    if (session && session.page !== page) {
      const previous = session.page;
      session = null;
      paint(previous);
    }
    if (page !== "picks") ticketChecks.clear();
    if (page === "bracket") paint(page);
    else if (page === "picks" && App.simulatable(state.stage) && App.cardModeNow() === "tracking") paint(page);
  }

  function run(job, requested) {
    job.pending = true;
    job.failed = false;
    const revision = (job.revision || 0) + 1;
    job.revision = revision;
    paint(job.page);
    let search;
    const slice = () => {
      if (current(job.page) !== job || revision !== job.revision) { if (!session) paint(job.page); return; }
      try {
        search ??= S.createSwissHypothesis({ ...job, directions: requested });
        const deadline = performance.now() + 8;
        do {
          if (search.step()) {
            const result = search.result, previous = job.result;
            if (previous) {
              Object.assign(result.examples, previous.examples);
              Object.assign(result.proofs, previous.proofs);
              for (const outcome of directions) {
                const key = (condition) => JSON.stringify(condition.map(({ key, winner }) => [key, winner]));
                const proofs = [...result.conditions[outcome], ...previous.conditions[outcome]];
                result.conditions[outcome] = [...new Map(proofs.map((proof) => [key(proof), proof])).values()];
              }
              result.requirements ??= previous.requirements;
              for (const outcome of directions) {
                if (result.statuses[outcome] === "not-requested") result.statuses[outcome] = previous.statuses[outcome];
                if (result.examples[outcome]) result.statuses[outcome] = "found";
              }
              result.guaranteed ??= previous.guaranteed;
            }
            job.result = result;
            job.pending = false;
            paint(job.page);
            return;
          }
        } while (performance.now() < deadline);
        setTimeout(slice, 0);
      } catch (error) {
        console.error(error);
        job.pending = false;
        job.failed = true;
        paint(job.page);
      }
    };
    requestAnimationFrame(() => setTimeout(slice, 0));
  }

  function start(card, page, probability) {
    const inputs = snapshot(card);
    if (!inputs || App.currentPage() !== page) return;
    const ticket = page === "picks", cached = ticketResults.get(card);
    if (ticket && (!extremeForecast(probability) || App.cardModeNow() !== "tracking" ||
        cached?.key !== inputs.key || !shortcut(cached.result))) return;
    session = { ...inputs, card, page, direction: null, preview: false, result: ticket ? cached.result : null,
      ticketMode: ticket ? "tracking" : null };
    if (ticket) paint(page);
    else run(session, directions);
  }

  function shortcut(result) {
    if (!result || result.guaranteed) return null;
    const { hit, miss } = result.proofs;
    return hit && miss ? "hypothesis.shortcutBoth" : hit ? "hypothesis.shortcut-miss" : miss ? "hypothesis.shortcut-hit" : null;
  }

  function close() {
    if (!session) return;
    const { page } = session;
    session = null;
    paint(page);
  }

  function openExample(direction) {
    const job = current(App.currentPage());
    if (!job?.result?.examples[direction]) return;
    const previous = job.page;
    job.direction = direction;
    job.preview = true;
    job.page = "bracket";
    if (previous !== "bracket") {
      paint(previous);
      App.showPage("bracket");
    } else paint("bracket");
  }

  function backToDraft() {
    const job = current("bracket");
    if (!job) return;
    job.preview = false;
    paint("bracket");
  }

  function toTicket() {
    const job = current("bracket");
    if (!job?.result || job.pending) return;
    job.direction ??= directions.find((outcome) => job.result.examples[outcome]) ?? null;
    job.preview = false;
    job.page = "picks";

    job.ticketMode = App.cardModeNow();
    if (job.ticketMode !== "tracking") App.setActiveCard(state.cards.indexOf(job.card));
    paint("bracket");
    App.showPage("picks");
    paint("picks");
    const index = state.cards.indexOf(job.card);
    $(`ticketHypothesisHeading-${index}`)?.focus();
  }

  function findOther(direction) {
    const job = current("bracket");
    if (job && !job.pending && directions.includes(direction) && job.result?.statuses[direction] === "not-requested") run(job, [direction]);
  }

  const outcomeLabel = (direction) => t(`hypothesis.${direction}`);
  const heading = (job) => t("hypothesis.heading", { card: job.card.name, n: job.target,
    point: job.context.live ? t("tracking.live") : App.timelinePointLabel(job.context.endRound) });

  const sectionLabel = (direction) => t(direction === "hit" ? "hypothesis.sectionHit" : "hypothesis.sectionMiss");

  const roundLabel = (round) => t("tracking.roundShort", { n: round });

  function matchLine({ a, b, winner, round }) {
    return th("hypothesis.resultInRound", { round: roundLabel(round),
      winner: state.teams[winner].name, loser: state.teams[winner === a ? b : a].name });
  }

  function proofHTML(job, outcome) {
    const result = job.result;
    if (!result) return "";
    if (result.guaranteed === outcome) return `<p>${th(`hypothesis.guaranteed-${outcome}`, { n: job.target })}</p>`;
    const conditions = result.conditions[outcome];
    if (!conditions.length) return "";
    const singles = conditions.filter((condition) => condition.length === 1);
    const pairs = conditions.filter((condition) => condition.length > 1);
    const leading = singles.length ? singles : [pairs.shift()];
    const pills = leading.map((condition) => `<ul class="hypothesis-condition" role="list" aria-label="${esc(t("hypothesis.conditionLabel"))}">
      ${condition.map(({ a, b, winner, round }) => `<li class="hypothesis-matchup">
        <span class="hypothesis-round">${esc(roundLabel(round))}</span>${App.teamChip(winner)}
        <span>${esc(t("hypothesis.beats"))}</span>${App.teamChip(winner === a ? b : a)}</li>`).join("")}</ul>`).join("");
    return `${pills}${pairs.length ? `<details class="hypothesis-alternatives"><summary>${th("hypothesis.moreGuarantees", { n: pairs.length })}</summary>
        <ol>${pairs.map((condition) => `<li><ul>${condition.map((match) => `<li>${matchLine(match)}</li>`).join("")}</ul></li>`).join("")}</ol></details>` : ""}`;
  }

  function requirementsHTML(job, outcome) {
    const { result } = job;
    if (!result || result.guaranteed || !result.examples[outcome]) return "";
    if (!result.exhaustive) return `<p class="muted">${esc(t("hypothesis.sharedNotChecked"))}</p>`;
    const shared = result.requirements[outcome];
    if (!shared?.length) return `<p class="muted">${esc(t("hypothesis.noSharedResults"))}</p>`;
    return `<div class="hypothesis-requirements"><strong>${esc(t("hypothesis.requiredResults"))}</strong>
      <ul>${shared.map((match) => `<li>${matchLine(match)}</li>`).join("")}</ul>
      <p class="muted">${esc(t("hypothesis.requiredNotSufficient"))}</p></div>`;
  }

  function exampleHTML(job, direction) {
    const example = job.result?.examples[direction];
    if (!example) return "";
    const note = job.page === "bracket" && job.preview ? esc(t("hypothesis.followPins")) : "";
    const grouped = new Map();
    if (note) for (const match of example.trace) {
      if (match.fixed) continue;
      if (!grouped.has(match.round)) grouped.set(match.round, []);
      grouped.get(match.round).push(match);
    }
    return `<p><b>${th("hypothesis.exampleScore", { label: outcomeLabel(direction), score: fmtInt(example.score), target: fmtInt(job.target) })}</b></p>
      ${note ? `<p class="muted">${note}</p><details class="hypothesis-pin-list"><summary>${esc(t("hypothesis.pinList"))}</summary>
        <ul>${Array.from(grouped, ([round, matches]) => `<li><b>${esc(roundLabel(round))}</b><ul>${matches.map(({ a, b, winner }) =>
          `<li>${th("hypothesis.pinMatch", { winner: state.teams[winner].name, loser: state.teams[winner === a ? b : a].name })}</li>`).join("")}</ul></li>`).join("")}</ul></details>` : ""}`;
  }

  function statusText(job, direction) {
    const status = job.result?.statuses[direction];
    if (status === "found") return outcomeLabel(direction);
    if (job.pending) return t("hypothesis.searching");
    if (job.failed) return t("hypothesis.unavailable");
    if (status === "ruled-out" || status === "not-found") return t(`hypothesis.${status}-${direction}`);
    return "";
  }

  function updateTicket(el, card, probability) {
    const index = +el.dataset.card;
    const trigger = el.querySelector(".hypothesis-trigger"), panel = el.querySelector(".hypothesis-ticket");
    if (!panel) return;
    const job = current("picks"), open = job?.card === card;
    const label = trigger && App.currentPage() === "picks" ? shortcut(checkTicket(card, probability)) : null;
    const focus = document.activeElement;
    const focused = panel.contains(focus) || focus === trigger;
    if (trigger) {
      trigger.hidden = !label;
      trigger.textContent = label ? t(label) : "";
      trigger.setAttribute("aria-expanded", String(!!open));
      trigger.onclick = label ? () => open ? close() : start(card, "picks", probability) : null;
    }
    panel.hidden = !open;
    if (!open) {
      if (focused && (focus !== trigger || trigger?.hidden)) (label ? trigger : el.querySelector(".card-name"))?.focus({ preventScroll: true });
      return;
    }
    const selected = job.direction;
    const hasExample = directions.some((direction) => job.result?.examples[direction]);
    const headingEl = $(`ticketHypothesisHeading-${index}`);
    const title = heading(job);
    if (headingEl.textContent !== title) headingEl.textContent = title;
    const statusEl = panel.querySelector("[role=status]");
    statusEl.classList.add("hypothesis-found");
    const announcement = hasExample ? t("hypothesis.ready") : "";
    if (statusEl.textContent !== announcement) statusEl.textContent = announcement;
    const endpoint = Number.isFinite(probability) && [pct(0), pct(1)].includes(pct(probability));
    const details = panel.querySelector(".hypothesis-ticket-details");
    const html = `<div class="hypothesis-directions">${directions.map((direction) => {
      const proof = proofHTML(job, direction);
      const show = job.result?.examples[direction] && (!proof || direction === selected);
      return `<section class="hypothesis-direction ${direction}"><h5>${esc(sectionLabel(direction))}</h5>
        <div class="hypothesis-proof">${proof}</div>
        ${requirementsHTML(job, direction)}
        ${show ? `<div class="hypothesis-score">${exampleHTML(job, direction)}</div>
          <button type="button" class="btn small" data-hypothesis-show="${direction}">${esc(t("hypothesis.show"))}</button>`
          : proof ? "" : `<p>${esc(statusText(job, direction) || t("hypothesis.noCondition"))}</p>`}</section>`;
    }).join("")}</div>${endpoint ? `<p class="muted">${esc(t("hypothesis.estimate"))}</p>` : ""}`;
    if (details.dataset.html !== html) { details.innerHTML = html; details.dataset.html = html; }
    details.onclick = (event) => {
      const button = event.target.closest("button[data-hypothesis-show]");
      if (button) openExample(button.dataset.hypothesisShow);
    };
    const dismiss = panel.querySelector("[data-hypothesis-close]");
    dismiss.textContent = t("hypothesis.close");
    dismiss.onclick = () => {
      close();
      if (!trigger) document.querySelector(`#cards .pcard[data-card="${index}"] .card-name`)?.focus({ preventScroll: true });
    };
  }

  App.hypothesis = { current, canExplore, start, close, openExample, backToDraft, toTicket, findOther,
    heading, proofHTML, requirementsHTML, statusText, exampleHTML, outcomeLabel, sectionLabel, updateTicket, navigate };
})();
