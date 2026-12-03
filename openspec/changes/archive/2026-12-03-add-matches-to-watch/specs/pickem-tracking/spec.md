## ADDED Requirements

### Requirement: Next round impact for Swiss cards

My Picks SHALL show up to three known unresolved fixtures for the selected complete Swiss tracking card when its target is still open, ordered by the absolute gap between the two estimated conditional chances of reaching the target. The calculation SHALL use the recorded destination and the ticket headline’s current model and odds view.

#### Scenario: Two winner estimates

- **WHEN** a known unresolved fixture is among the highest-ranked matches
- **THEN** My Picks shows the target chance if each team wins, side by side, the difference in percentage points, and which winner helps the card when the displayed estimates differ
- **AND** a fixture can rank even if neither team appears on the card
- **AND** each estimate is labeled as the card’s chance of hitting its target if that team wins
- **AND** ranking uses the unrounded gap with stable ordering for ties

#### Scenario: Live, replay and comparison

- **WHEN** a viewer selects Live, a historical point, or a timeline comparison
- **THEN** the analysis uses the recorded Live results including a partial round, the historical snapshot, or the comparison destination respectively
- **AND** fixtures with recorded winners at that snapshot and fixtures known only through draft pins or projections are excluded

#### Scenario: Changing the selected card or forecast inputs

- **WHEN** the selected card, its picks, the target, the recorded destination or the active model changes
- **THEN** the estimates reflect the new inputs and results from outdated requests do not appear

#### Scenario: Analysis is unavailable

- **WHEN** the card is incomplete, its outcome is settled, the model is unavailable, or there are no eligible fixtures
- **THEN** an incomplete card omits the disclosure, and an eligible tracking card shows the applicable explanation without displaying stale estimates
- **AND** the feature is unavailable in Build mode and playoffs

#### Scenario: Open a card disclosure

- **WHEN** the viewer opens **Next round impact** under a complete card’s picks
- **THEN** that card expands in place and the matches appear as individual head-to-head rows with the two probabilities, their bars, and the percentage-point gap
- **AND** other cards stay collapsed and retain their headline odds

#### Scenario: Forecasts and proved conditions on the same card

- **WHEN** an existing proof shows that one result in the ranked list guarantees a clinch or bust
- **THEN** the panel labels that result with the guarantee alongside its conditional estimate
- **AND** the panel preserves access to existing multi-match proofs, proofs outside the ranked list and available example paths
- **AND** a probability estimate alone never receives a guarantee label

#### Scenario: Copy picks as an image

- **WHEN** the viewer copies the cards as an image with a Next round impact disclosure expanded
- **THEN** the image excludes the disclosure and its contents from the captured layout
- **AND** the disclosure remains expanded in My Picks

### Requirement: Explore a watched match on Bracket

Each displayed winner SHALL offer a read-only Swiss Bracket preview at the fixture, using the same recorded destination with only that winner assumed.

#### Scenario: Preview and return

- **WHEN** the viewer opens either winner on Bracket and returns to My Picks
- **THEN** Bracket distinguishes the hypothetical result from recorded winners and leaves other unresolved matches open
- **AND** the viewer returns to the same expanded card and viewing point
- **AND** the flow preserves recorded results, saved draft, picks, settings and timeline selection

#### Scenario: Search for a miss after assuming a winner

- **WHEN** the viewer requests a miss example from a single-winner preview
- **THEN** the search keeps the assumed winner and recorded winners fixed across legal completions
- **AND** any example continues from that assumption while keeping all hypothetical winners visually distinct from recorded winners
- **AND** the preview distinguishes a proved impossibility from reaching the search limit without finding an example

#### Scenario: Phone, keyboard and language support

- **WHEN** the viewer uses a narrow phone, keyboard navigation, or either supported language
- **THEN** both estimates and their preview actions remain readable and usable without horizontal scrolling or hover
- **AND** labels, status messages and displayed numbers use English or Brazilian Portuguese according to the viewer’s language
