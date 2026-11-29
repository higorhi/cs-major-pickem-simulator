# Spec Delta

## ADDED Requirements

### Requirement: Pick consensus on My picks
My picks SHALL show Pick consensus in ticket view for Swiss and playoff stages with a resolved team field. The digest SHALL appear to the right of the cards when space allows and below them otherwise, with no horizontal page scrolling. It SHALL be hidden in build and edit modes and on unresolved stages. Existing charts SHALL remain below the card area.

#### Scenario: Review cards on a wide screen
- **WHEN** My picks shows Swiss or playoff tickets at a width that fits the card and digest side by side
- **THEN** the digest appears to the right of the cards in the same panel

#### Scenario: Review cards on a phone
- **WHEN** My picks shows Swiss or playoff tickets at a width from 320 through 430 CSS pixels
- **THEN** cards appear first and the digest follows without requiring horizontal page scrolling
- **AND** a Jump to consensus control near the panel header moves focus to the digest without changing the route

#### Scenario: Enter and exit editing
- **WHEN** the user selects Edit picks from Swiss or playoff ticket view
- **THEN** the digest is hidden throughout editing, including when the phone team picker is closed
- **AND** Done editing returns the digest alongside or below the tickets, according to available width

#### Scenario: Switch from Swiss to playoffs
- **WHEN** the user switches from Swiss tickets to playoff tickets with a resolved field
- **THEN** the digest shows playoff categories with no leftover Swiss rankings, callout, or expanded card names

#### Scenario: Switch to an unresolved stage
- **WHEN** the user switches from a resolved stage to a stage with no resolved team field
- **THEN** no digest or empty digest column is shown

### Requirement: Pick editor transitions
When motion is enabled, Edit picks and Done editing SHALL fade out the outgoing digest or editor tools, animate the card layout into place, and reveal the incoming panel. Reduced motion SHALL switch modes immediately. The phone editor SHALL still open its team picker only when a slot is selected.

#### Scenario: Open the Swiss editor on desktop
- **WHEN** the user selects Edit picks with the digest visible and motion enabled
- **THEN** the digest fades out before the team pool appears, and the cards move into the editing layout

#### Scenario: Return to the digest with reduced motion
- **WHEN** the user selects Done editing with reduced motion enabled
- **THEN** the digest is shown immediately without a transition

### Requirement: Consensus category selection uses glass
The selected consensus category SHALL use the same glass selection pill as page tabs, with a readable fallback and no sliding under reduced motion. Changing categories SHALL NOT switch pages.

#### Scenario: Switch a consensus category
- **WHEN** the user selects a different consensus category with motion enabled
- **THEN** the glass pill follows the selected category and the rankings update without navigating away
