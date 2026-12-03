# Next round impact

## Why

A card’s headline odds tell viewers how likely it is to reach its target. Viewers also want to know which upcoming match is worth following and which winner would help their card, including when neither result decides it outright.

## What Changes

- Add a collapsed **Next round impact** disclosure inside each complete Swiss tracking card. Show up to three known, unresolved fixtures ranked by the percentage-point gap between their conditional chances. Present each fixture as a single head-to-head row. Label both estimates as the chance of the card hitting its target if the corresponding team wins. Keep the disclosure outside copied card images.
- Use the recorded results at the selected viewing point and the same model settings and odds view as the ticket headline. Include partial-round results in Live and use the destination when comparing timeline points.
- Let viewers select either winner and open a read-only Bracket preview at that fixture. The preview assumes that winner and leaves other unresolved matches open. From this preview, viewers can look for an example of the card still missing its target with that winner assumed. Returning brings them back to the same card and viewing point.
- Show the existing **What decides this card?** proofs and example paths in the same disclosure. Label proved single-result conditions beside the corresponding outcomes and keep multi-match conditions together.
- Support narrow phones, keyboard navigation, English and Brazilian Portuguese. Start with Swiss tracking.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pickem-tracking` adds ranked conditional card forecasts and a temporary Swiss Bracket preview.

## Impact

My Picks ticket selection and rendering, tracking endpoint and model inputs, Swiss simulation and scoring, Bracket preview navigation, styles, and both locale dictionaries. The proposal requires no persisted data changes.

## Follow-ups

- Preview a legal pick swap before lock.
- Save and compare two Bracket scenarios.
- Show how sensitive card odds are to model settings and validate forecasts on later matches.
- Build a watch-party view for imported cards that shows who benefits from each result.

Implementation approved with the conditioned miss search included.
