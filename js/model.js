/*
 * Rating model: turns VRS points, HLTV points and manual tweaks into per-map win probabilities.
 *
 * Everything is expressed as a "strength" in natural-log odds (nats). For two teams,
 *     P(a beats b in one map / Bo1) = 1 / (1 + exp(strength_b - strength_a))
 *
 *  VRS   Valve's VRS is an Elo-like (fixed-RD Glicko) rating. Valve's own expected-score formula is
 *            E = 1 / (1 + 10^(g * dR / -400)),  g = 1 / sqrt(1 + 3 Q^2 RD^2 / pi^2),  Q = ln(10)/400,  RD = 75
 *        so one VRS point is worth  ln(10) * g / 400  nats  (g ~ 0.973; a 400 pt gap ~ 90%).
 *  HLTV  HLTV does not publish a win-probability formula. Its points behave roughly log-linearly, so we use
 *            hltvScale * ln(points)
 *        and, by default, calibrate hltvScale by regressing VRS on ln(HLTV points) across the field, so that
 *        both signals live on the same scale and the blend weight means what it says.
 *  Manual adjustment is in Elo points on the usual 400 scale.
 */
(function (root, factory) {
  const engine = typeof module === "object" && module.exports ? require("./engine.js") : root.MajorSim;
  const api = factory(engine);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MajorSim = Object.assign(root.MajorSim || {}, api);
})(typeof self !== "undefined" ? self : this, function (engine) {
  "use strict";

  const RD = 75;
  const Q = Math.LN10 / 400;
  /** Glicko attenuation factor for RD = 75 (~0.973). */
  const GLICKO_G = 1 / Math.sqrt(1 + (3 * Q * Q * RD * RD) / (Math.PI * Math.PI));

  const DEFAULT_SETTINGS = Object.freeze({
    vrsWeight: 0.5,       // 0 = HLTV only, 1 = VRS only
    vrsScale: 400,        // VRS points per factor-10 odds before the Glicko g factor (Valve: 400)
    hltvScaleMode: "auto", // "auto" = calibrate against VRS, "manual" = use hltvScaleManual
    hltvScaleManual: 0.6,
  });

  const natsPerVrsPoint = (settings) => (Math.LN10 * GLICKO_G) / settings.vrsScale;
  const eloToNats = (elo) => (elo * Math.LN10) / 400;
  const natsToElo = (nats) => (nats * 400) / Math.LN10;
  const logistic = (x) => 1 / (1 + Math.exp(-x));
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

  /** Rank raw snapshot scores without reordering the stage's seeded teams. */
  function rankRatingScores(teams, system) {
    const order = teams.map((_, i) => i).sort((a, b) => teams[b][system] - teams[a][system] || a - b);
    const ranks = Array(teams.length);
    order.forEach((i, pos) => {
      const prev = order[pos - 1];
      ranks[i] = pos > 0 && teams[i][system] === teams[prev][system] ? ranks[prev] : pos + 1;
    });
    return { order, ranks };
  }

  /** OLS slope of VRS points on ln(HLTV points), converted to nats per ln-point. */
  function calibrateHltvScale(teams, settings = DEFAULT_SETTINGS) {
    const x = teams.map((t) => Math.log(Math.max(t.hltv, 1)));
    const y = teams.map((t) => t.vrs);
    const mx = mean(x), my = mean(y);
    let sxy = 0, sxx = 0;
    for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
    return sxx ? (sxy / sxx) * natsPerVrsPoint(settings) : DEFAULT_SETTINGS.hltvScaleManual;
  }

  /** Correlation between VRS points and ln(HLTV points), for the diagnostics panel. */
  function vrsHltvCorrelation(teams) {
    const x = teams.map((t) => Math.log(Math.max(t.hltv, 1)));
    const y = teams.map((t) => t.vrs);
    const mx = mean(x), my = mean(y);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < x.length; i++) {
      sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2;
    }
    return sxy / Math.sqrt(sxx * syy);
  }

  /**
   * @param teams     [{ vrs, hltv, adjust? }]
   * @param adjusts   optional array overriding team.adjust (Elo points)
   * @returns { strength[], vrsNats[], hltvNats[], adjustNats[], hltvScale, prob[][] } (all centred on the field mean)
   */
  function buildModel(teams, settings = DEFAULT_SETTINGS, adjusts = null) {
    const s = { ...DEFAULT_SETTINGS, ...settings };
    const hltvScale = s.hltvScaleMode === "manual" ? s.hltvScaleManual : calibrateHltvScale(teams, s);
    const perPoint = natsPerVrsPoint(s);
    const rawVrs = teams.map((t) => t.vrs * perPoint);
    const rawHltv = teams.map((t) => hltvScale * Math.log(Math.max(t.hltv, 1)));
    const mv = mean(rawVrs), mh = mean(rawHltv);
    const vrsNats = rawVrs.map((v) => v - mv);
    const hltvNats = rawHltv.map((v) => v - mh);
    const adjustNats = teams.map((t, i) => eloToNats(adjusts ? adjusts[i] ?? 0 : t.adjust ?? 0));
    const strength = teams.map((_, i) => s.vrsWeight * vrsNats[i] + (1 - s.vrsWeight) * hltvNats[i] + adjustNats[i]);
    const prob = strength.map((a) => strength.map((b) => logistic(a - b)));
    return { settings: s, strength, vrsNats, hltvNats, adjustNats, hltvScale, prob };
  }

  /** Win probability of a over b for a single signal (nats array), as Bo1. */
  const pairProb = (nats, a, b) => logistic(nats[a] - nats[b]);

  /** Pick by raw VRS, using the input seed order for ties. Return stable team keys. */
  function upsetPreviewPair(teams) {
    if (teams.length < 2 || !teams.every((team) => Number.isFinite(team.vrs))) return null;
    return rankRatingScores(teams, "vrs").order.slice(0, 2).map((i) => teams[i].key);
  }

  /** Evaluate the same seeded field and blended Bo1 model at each slider step. */
  function upsetPreviewCurve(teams, settings, adjusts, [a, b], { min, max, step }) {
    const samples = [];
    for (let scale = min; scale <= max; scale += step) {
      const p = buildModel(teams, { ...settings, vrsScale: scale }, adjusts).prob[a][b];
      samples.push({ scale, a: p, b: 1 - p });
    }
    return samples;
  }

  function officialModelEvidence(view) {
    if (!view?.ratingReady) return null;
    const flat = view.teams.map(() => view.teams.map(() => 0.5));
    const { trace } = engine.runPartialScenario(flat, { fixed: view.results, series: view.series });
    if (trace.length !== view.totalMatches || trace.some((match) => match.winner == null)) return null;
    return { id: view.id, label: view.label, teams: view.teams, matches: trace };
  }

  function fitMajorForm(evidence) {
    const { teams, matches } = evidence;
    const baseline = buildModel(teams, DEFAULT_SETTINGS, teams.map(() => 0));
    const offsets = teams.map(() => 0);
    const outcomes = teams.map(() => []);
    const strengthGap = (a, b) => baseline.strength[a] - baseline.strength[b];
    for (const { round, a, b, winner, bo } of matches) {
      const probability = engine.seriesProb(logistic(strengthGap(a, b)), bo);
      outcomes[a].push({ round, opponent: teams[b].name, probability, won: winner === a, bo });
      outcomes[b].push({ round, opponent: teams[a].name, probability: 1 - probability, won: winner === b, bo });
    }

    // Gaussian prior with precision 2 in log-odds space. Fit both sides of every series.
    for (let step = 0; step < 160; step++) {
      const gradient = offsets.map((offset) => 2 * offset);
      for (const { a, b, winner, bo } of matches) {
        const win = winner, loss = winner === a ? b : a;
        const map = logistic(strengthGap(win, loss) + offsets[win] - offsets[loss]);
        const series = engine.seriesProb(map, bo);
        const derivative = bo === 1 ? map * (1 - map) : 6 * map ** 2 * (1 - map) ** 2;
        const slope = -derivative / Math.max(series, Number.EPSILON);
        gradient[win] += slope;
        gradient[loss] -= slope;
      }
      for (let i = 0; i < offsets.length; i++) offsets[i] -= 0.08 * gradient[i];
    }

    return Object.fromEntries(teams.map(({ key }, i) => {
      const path = outcomes[i];
      const elo = Math.max(-50, Math.min(50, Math.round(natsToElo(offsets[i]) * 0.5)));
      return [key, { path, elo, wins: path.filter(({ won }) => won).length,
        expected: path.reduce((total, match) => total + match.probability, 0) }];
    }));
  }

  function fitUpsets(evidence, settings, { min, max, step }) {
    const count = evidence.reduce((total, { matches }) => total + matches.length, 0);
    if (count < 20) return null;
    const candidates = [];
    for (let scale = min; scale <= max; scale += step) {
      let loss = 0;
      for (const { teams, matches } of evidence) {
        const { prob } = buildModel(teams, { ...settings, vrsScale: scale }, teams.map(() => 0));
        for (const { a, b, winner, bo } of matches) {
          loss -= Math.log(Math.max(Number.EPSILON, engine.seriesProb(prob[winner][winner === a ? b : a], bo)));
        }
      }
      const penalty = ((scale - DEFAULT_SETTINGS.vrsScale) / 200) ** 2 / 2;
      candidates.push({ scale, loss, score: loss + penalty });
    }
    const losses = candidates.map(({ loss }) => loss);
    if (!losses.length || Math.max(...losses) - Math.min(...losses) < 1e-8) return null;
    return candidates.reduce((best, candidate) => candidate.score < best.score ? candidate : best).scale;
  }

  return {
    GLICKO_G, DEFAULT_SETTINGS, rankRatingScores, upsetPreviewPair, upsetPreviewCurve,
    eloToNats, natsToElo, logistic, officialModelEvidence, fitMajorForm, fitUpsets,
    calibrateHltvScale, vrsHltvCorrelation, buildModel, pairProb,
  };
});
