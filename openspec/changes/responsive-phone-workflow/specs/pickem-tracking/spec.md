# Spec Delta

## ADDED Requirements

### Requirement: Narrow-screen card editing
On narrow screens, My picks SHALL let users create, switch between, and edit Swiss and playoff cards using tap or keyboard controls without requiring drag. The builder SHALL identify the active card and retain existing placement, lock, and persistence rules.

#### Scenario: Build and edit a Swiss card
- **WHEN** a user creates a Swiss card at a supported phone width and activates a pick slot
- **THEN** the user can choose an eligible team, replace or remove a pick from a filled slot, and fill the card without zooming or scrolling the page sideways

#### Scenario: Edit a playoff card
- **WHEN** a user edits a playoff card at a supported phone width
- **THEN** they can choose, replace, and remove picks using touch controls subject to the usual playoff dependencies

#### Scenario: Switch cards and return after reload
- **WHEN** a user edits one card, switches to another, and reopens the same stage in a browser with storage available
- **THEN** the edits remain on the original card and did not change the other card

#### Scenario: Edit a locked stage
- **WHEN** a user opens the builder through Edit picks on a locked stage
- **THEN** the lock note remains visible and the user can return to tracking after editing

### Requirement: Narrow-screen tracking tickets
On narrow screens, each tracking ticket SHALL lead with its headline chance or Busted status, comparison delta when applicable, and available progress counts. Picks and the trend SHALL be readable without horizontal page scrolling, and the trend's available values SHALL be accessible without hover.

#### Scenario: Check a card in Portuguese
- **WHEN** a user opens a tracked card at a supported phone width with Brazilian Portuguese selected
- **THEN** the headline and progress remain readable, picks and trend fit within the page, and the user can inspect an available trend value without a mouse
