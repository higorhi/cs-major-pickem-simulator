# pickem-tracking Specification

## Purpose

Makes Pick’Em cards behave like the game: built before a stage locks with only the information available then, and afterwards tracked as results come in, with the chance of success over time.

## Requirements

### Requirement: Picks lock
A stage’s picks SHALL count as locked once the stage has any real result or its start date has passed. Before the lock, viewing is always at “Picks lock”.

#### Scenario: Upcoming stage
- **WHEN** a stage has no results, has not started and a card has empty picks
- **THEN** its cards open in build mode with the drag-and-drop builder and team pool

#### Scenario: Collapsing complete cards before the lock
- **WHEN** all cards are complete on an open stage
- **THEN** the stage opens in the compact ticket view, and “Edit picks” / “Done editing” toggles the builder at any time

#### Scenario: First result closes the builder
- **WHEN** the builder is open and the first real result of the stage is recorded
- **THEN** the cards switch to the tracking view

#### Scenario: Locked stage
- **WHEN** a stage has real results
- **THEN** its cards open in tracking mode with a “Locked” badge showing the stage start date

### Requirement: Build mode uses start-of-stage odds
In build mode, and whenever the viewing point is “Picks lock”, the team pool, card stats and Maximize SHALL use simulations without any real result of the stage.

#### Scenario: Building on a finished stage
- **WHEN** the user views a finished stage at “Picks lock”
- **THEN** the pool shows pre-stage chances (no 100% / 0% certainties) and Maximize picks the best card from pre-stage odds

### Requirement: Builder helps finish a card
In the builder, pool teams already on the card being edited (the last card touched) SHALL be dimmed with a check, and Maximize SHALL only be offered on cards that still have empty picks.

#### Scenario: Placing a team
- **WHEN** the user drops NAVI on Card A
- **THEN** NAVI’s pool tile dims with a check while Card A is the active card

#### Scenario: Full card
- **WHEN** a card has all its picks
- **THEN** its Maximize button and goal picker are not shown

### Requirement: Cards are named and kept
Every card SHALL have an editable name (up to 24 characters) in its title, renamable in any mode, so a player can track friends’ cards next to their own. Names and picks SHALL be saved per stage and restored when the page is reopened. Pool chips and bracket badges SHALL use a short tag from the name (“Card A” → “A”, “Higor” → “HI”).

#### Scenario: Tracking a friend
- **WHEN** the user renames Card B to “Davi”, closes the page and opens it the next day
- **THEN** Davi’s card is there with its picks, its chance over time and its what-if score on the Bracket page

#### Scenario: Renaming during a simulation
- **WHEN** a simulation finishes while the user is typing a card name
- **THEN** the typing is not interrupted and the card updates when the name field loses focus

### Requirement: Cards can be exported and imported
The user SHALL be able to export the cards of every stage of the event, and nothing else (no results, settings or simulations), as a share code (text for chat) or a file, and import such a code or file to add the cards to their own or replace them. Imports SHALL reject other events, drop teams not in a stage, keep at most eight cards per stage and number duplicate names.

#### Scenario: Sharing with a friend
- **WHEN** a friend pastes the share code from “Export” into “Import” and chooses Add to my cards
- **THEN** the cards appear next to their own, with the same picks, and stay after reloading

#### Scenario: Wrong event
- **WHEN** a code from another Major is pasted
- **THEN** Import stays disabled and the dialog names the event the cards belong to

### Requirement: Maximize never uses results
Maximize SHALL always choose cards from start-of-stage simulations, at any viewing point, and say so (“uses the odds at picks lock”).

#### Scenario: Maximize after round 4
- **WHEN** the user clicks Maximize while viewing “After R4”
- **THEN** the card chosen is the same one Maximize gives at “Picks lock”, and the button’s tip says it uses the odds at picks lock

### Requirement: Tracking view
After the lock, each card SHALL show as a ticket: its picks with status (right, wrong, open; open picks show their current chance), a headline chance of reaching the target at the viewing point, and counts of right, wrong and open picks. The builder and team pool are hidden.

#### Scenario: Ticket after round 2
- **WHEN** viewing “After R2” with a card whose 3–0 pick lost a match
- **THEN** that pick shows as wrong, the other picks show their chance, and the headline gives the card’s chance of 5+ right after round 2

### Requirement: Editing after the lock
In tracking mode an “Edit picks” action SHALL reopen the builder for that stage, with a note that in the game picks are locked at the stage start, and a way back to tracking.

#### Scenario: Edit after lock
- **WHEN** the user clicks “Edit picks” on a locked stage
- **THEN** the builder opens with the note, and the card stats keep using the viewing point

### Requirement: Chance over time
Each complete card SHALL show a trend of its headline chance at every reached timeline point, from Picks lock to the latest reached point, with the viewing point highlighted. Points fill in as their simulations finish; until then they show as pending.

#### Scenario: Trend after three rounds
- **WHEN** rounds 1–3 are complete
- **THEN** the card’s trend has four values (lock, R1, R2, R3) and hovering a value shows the chance at that point

#### Scenario: Results change
- **WHEN** a real result is added or changed
- **THEN** the affected trend points recompute in the background without blocking the page

### Requirement: Ticket headline and what-if score are separate
The card’s ticket SHALL show only the forecast and real progress; the score of the what-if bracket SHALL appear on the Bracket page.

#### Scenario: What-if draw
- **WHEN** the user rolls a sampled draw on the Bracket page
- **THEN** each card’s what-if score appears there, and the ticket on My picks is unchanged

### Requirement: Swiss pick placement feedback
A successful placement in the Swiss Pick’Em builder SHALL visibly confirm the destination slot without delaying the pick update or save. Feedback SHALL work for click, keyboard placement, and drag and SHALL preserve existing placement rules and keyboard focus behavior.

#### Scenario: Place a team in a slot
- **WHEN** the user places a team into a valid empty or occupied slot
- **THEN** the destination is visibly confirmed and the card immediately reflects the accepted pick

#### Scenario: Cancel or reject a drop
- **WHEN** a drop is canceled or rejected
- **THEN** no successful placement is shown

#### Scenario: Place with reduced motion
- **WHEN** the user completes a valid placement with reduced motion enabled
- **THEN** the destination is distinguishable without a traveling logo or a moving or pulsing slot
