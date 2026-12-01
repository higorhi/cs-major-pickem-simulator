# Design

## Context

The stage model blends published VRS and HLTV points, then adds manual Elo in log-odds space. The simulator converts per-map probabilities to series probabilities using the fixture format. Singapore Stage 3 has a published field and pre-stage ratings. Stage 2 currently ships with no confirmed result rows, so the live app cannot reconstruct every qualifier's path from its bundled data.

## Goals / Non-Goals

**Goals:** Show the strength of each qualifier's path, let users run a form-adjusted forecast, and translate an Elo edit into matchup probabilities.

**Non-goals:** Change published points, seed order, or the existing rules for recording results. The subtle 3–0 tile treatment is a follow-up.

## Decisions

- Use the immediately preceding Swiss stage. Bundle verified Stage 2 match results and check that the resolver accepts them and that its eight qualifiers match the published Stage 3 field. Show form as unavailable with an explanation if the prerequisite results or baseline ratings are incomplete. User-generated scenarios and manually entered results are excluded from this first version.
- Use the previous stage's dated rankings and default model settings as a frozen pre-stage baseline for every series in that stage. This avoids using the result being scored as evidence for its own baseline. Use the fixture's actual best-of and display expected wins as the sum of those baseline series probabilities. This is conditional on the opponents actually faced. Swiss opponents depend on prior results, so expected wins describes the path and is unsuitable as an unconditional probability of qualifying.
- Fit one jointly regularized Elo offset per team across the whole source field, including eliminated opponents. For each match, add the difference in candidate team offsets to the baseline map log-odds via the existing Elo conversion, convert to the fixture's series win probability, and score the observed winner with Bernoulli log loss. Minimize total loss plus a zero-centered quadratic penalty. Use the fitted offsets with conservative transfer and a symmetric cap for the destination stage. Show the transferred values used by the model alongside the source match evidence. Freeze the source model so destination manual adjustments cannot feed back into the fit.
- Keep the stage-level form toggle off by default. When enabled, use transferred form as the editable stage-specific default. An explicit stage entry takes precedence, followed by enabled form, then the event-level adjustment. Clearing the stage entry restores the enabled suggestion. Display the active source and include the effective values in forecast, worker, cache, trend and replay identities. Use the same pre-destination form values on every destination replay point.
- In the Elo guide, show equal-baseline Bo1 examples for +50, +100 and +150 Elo, approximately 57%, 64% and 70%. In the existing matchup comparison, show probabilities from the current blended ranking baseline, after manual adjustments, and after form when enabled. Use the same teams and series format across the comparison and show percentage-point differences. Existing odds mean the same input change can have different effects in different matchups.

## Risks / Trade-offs

- The destination ranking editions already incorporate some of the source-stage results. Shrink and cap form offsets and evaluate transfer strength on historical Majors with date-correct ratings and chronological holdouts. Compare rankings-only against rankings-plus-form using next-stage series log loss and Brier score. Choose and document constants without tuning them on Singapore Stage 3 outcomes. With insufficient historical data, label form as exploratory and avoid claims of improved accuracy.
- Three to five matches give a noisy form estimate. Route difficulty and team overperformance should stay visible alongside the Elo offset so a 3–0 finish by a favorite does not automatically outrank a harder 3–1.
- Loading the official preset may replace local winners. Use explicit replacement when saved matches would be overwritten.
- For the later 3–0 indicator, use a confirmed prior-stage 3–0 finish as the trigger. A small flame and accessible “3–0 in previous stage” text would communicate the record even with form off. Any motion should respect reduced-motion settings.

## Restore official results

Bundle verified match rows as a preset for each supported closed stage. The official rows remain available for the Major form calculation. Keep that reference data outside the resolver's current immutable shipped-results overlay, which overrides user-entered winners and would prevent clearing or replacing them.

Seed the normal recorded-results store once per event and stage when the official preset is available and the browser has no prior recorded-results state for that stage. Existing recorded matches take precedence. Track initialization with the result state so a deliberate empty result set survives reload. For legacy storage, use explicit saved results or a saved clear as evidence that the stage has already been initialized. Older saves with no distinguishable result state receive the first-use default. Use the same flow for Singapore Stage 1 and Stage 2 and for later closed stages with a verified preset.

Add a stage-scoped **Load official results** action that copies the preset into the normal recorded-results store through the existing validation path. Make replacement explicit when the action would overwrite saved results. The loaded rows can be edited or cleared through the ordinary controls, and clearing stays in effect after reload. Users can then record any valid match winners. Swiss pairing, timeline, scoring, and stage resolution continue to consume user-recorded results under the existing rules, including the existing precedence for published next-stage seeds. No separate scenario store or cross-stage replay mechanism is required. Keep verified form evidence independent of these edits. Match codes can still serve as a sharing format.

## Fit Upsets from earlier stages

Use verified series from all earlier eligible stages of the same Major. On the first release, Stage 2 can fit from Stage 1 and Stage 3 can fit from Stages 1 and 2. Each source series uses its own stage's published pre-stage rankings and actual series format. Skip ineligible evidence and show which stages and how many matches were used. Stage 1 has no earlier-stage fit.

Fit only the existing Upsets scale. Evaluate each supported slider step using series log loss plus a predeclared penalty centered on the default scale. Keep the current ranking blend and HLTV scale mode fixed during the fit, recomputing automatic HLTV scaling per source field and candidate scale. In Manual mode, keep the entered HLTV scale fixed. Exclude manual Elo, form offsets, edited results, and destination-stage outcomes. Suppress suggestions when evidence is insufficient or the selected model is insensitive to the slider. Document the minimum evidence and regularization choices before inspecting destination outcomes.

Show the candidate before applying it. Applying moves the existing slider and changes only the current stage's saved settings. Manual edits remain available. A changed ranking blend or HLTV configuration invalidates an unapplied suggestion. Label the explanation as fitted on earlier results, and use chronological holdouts to assess prediction quality.

## Model lab layout

Give the Upsets slider and fit action a Ranking confidence panel, separate from simulation run settings. Put the Major form toggle in Team adjustments beside the per-team values it changes. Each eligible team row shows its record and suggested Elo in a disclosure, with expected wins and match-level evidence inside. When form is on, show its suggestion in the stage input and identify when it supplies the effective value. Start Stage 3 on the Stage 2 qualifiers and offer All teams beside that filter so event and stage values stay editable for the entire field. Put extended Elo guidance behind a disclosure.

Keep the shared preview in Head-to-head beside the team pickers, with a shortcut from Team adjustments. Use it to compare rankings at default Upsets, selected Upsets, manual Elo, and applied form. Use the same teams, ranking blend, HLTV mode, and format throughout. Each adjustment can be applied and undone independently.

## Initial calibration and evidence limits

Major form uses a Gaussian penalty with precision 2 in log-odds space. Transfer half of each fitted adjustment, round to whole Elo points, and cap the transferred result at ±50 Elo. The Upsets fit requires at least 20 eligible series and adds a quadratic penalty with a 200-point scale around the default of 400. These are conservative starting values. Singapore Stage 3 outcomes were unavailable when selected.

A single chronological check fits the settings on Singapore Stage 1 and scores the 33 Stage 2 series against their published pre-stage rankings. The form-only and combined rows are offline checks of the transfer, including form for Stage 1 qualifiers.

| Stage 2 forecast | Log loss | Brier |
| --- | ---: | ---: |
| Rankings baseline | 0.696 | 0.246 |
| Fitted Upsets (540) | 0.671 | 0.238 |
| Major form | 0.686 | 0.243 |
| Both | 0.669 | 0.237 |

This project bundles one Major with enough verified snapshots for that check. It provides no independent historical-Major replication or Stage 3 accuracy measurement. Treat both adjustments as exploratory.
