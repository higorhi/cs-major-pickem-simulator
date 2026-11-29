## ADDED Requirements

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
