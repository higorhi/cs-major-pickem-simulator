# Tasks

## 1. Verify source data

- [x] 1.1 Source and cite all 33 official Stage 2 results. Verify the resolver settles them without warnings and reproduces the eight published Stage 3 qualifiers. Document any source or fixture discrepancies before activating form.
- [x] 1.2 Build series baselines from the previous stage's published ranking editions and default settings. Cover actual best-of formats and report ineligibility for missing, invalid, or incomplete evidence.

## 2. Fit and apply form

- [x] 2.1 Implement the joint regularized Elo fit and deterministic transfer, including a symmetric cap. Verify that improbable wins have greater influence and that a short unbeaten run cannot create an unbounded offset.
- [x] 2.2 Compare chronological historical forecasts where the source datasets permit it. Document the regularization, transfer, cap, and out-of-sample results or the limits of available evidence.
- [x] 2.3 Add the stage-scoped, default-off toggle. Use form as an editable stage default beneath explicit manual overrides and verify cache invalidation, replay behavior, no carryover for direct invites, and exact baseline parity when disabled.

## 3. Explain the numbers in Model lab

- [x] 3.1 Show the record, expected wins, match-level evidence, form Elo, and the applied adjustment in English and Brazilian Portuguese.
- [x] 3.2 Add the Elo guide and matchup comparison for the same opponents and format. Verify +150 Elo from an even baseline produces approximately 70% in Bo1 and 79% in Bo3.
- [x] 3.3 Test Model lab and Stage 3 Odds with form on and off, including missing evidence, manual overrides, and phone layout. Run the existing suite and offline bundle.

## 4. Restore official results

- [x] 4.1 Separate the verified presets from the immutable shipped-results overlay for supported closed Swiss stages. Connect first-use loading and manual restoration to the existing stage-scoped recording and validation workflow. Persist initialization alongside recorded matches and preserve existing saves.
- [x] 4.2 Verify Stage 1 and Stage 2 start with official results in a fresh browser and that each stage can be edited, cleared, and restored. Cover existing results and independent initialization for each stage. Verify replacement is explicit, cleared results stay cleared across reloads, and the verified history used by Major form remains intact.

## 5. Fit and present ranking confidence

- [x] 5.1 Implement and test the bounded, regularized search on the existing slider steps. Cover Stage 1 ineligibility, Stage 2 using Stage 1, Stage 3 using both stages, incomplete evidence, Auto and Manual HLTV scaling, and exclusion of edited results and Elo adjustments.
- [x] 5.2 Place the form toggle and compact evidence in Team adjustments, with the applied Elo visible in the team row. Keep the shared matchup preview. Preserve independent manual controls and make preview, apply, and undo behavior clear in English and Brazilian Portuguese.
- [x] 5.3 Verify the combined matchup preview at phone and desktop widths. Compare default, fitted Upsets, form, and both adjustments on chronological holdouts where data permits, and report evidence limitations.
