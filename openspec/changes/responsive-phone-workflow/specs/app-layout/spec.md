# Spec Delta

## ADDED Requirements

### Requirement: Narrow-screen navigation
At viewport widths from 320 through 430 CSS pixels, the app SHALL keep event, stage, viewing moment, and page navigation in that order. The active stage, viewing moment, and page SHALL be identifiable, and all four pages SHALL remain reachable without horizontal page scrolling.

#### Scenario: Open and navigate on a phone
- **WHEN** a user opens a stage without a page in the URL at a supported phone width
- **THEN** My picks opens, and the user can switch stages and reach any page by tapping without zooming or scrolling the page sideways

#### Scenario: Rotate or resize during use
- **WHEN** the viewport changes between compact and wide layouts
- **THEN** the event, stage, page, and viewing moment remain selected

### Requirement: Narrow-screen bracket round view
On narrow screens, Bracket SHALL default to a round-by-round match list and offer the full bracket as an overview. The list SHALL support what-if picks using the same draft, projection rules, and card scores as the full bracket. A match tap in what-if mode SHALL NOT record a real result.

#### Scenario: Try an outcome and reopen the bracket
- **WHEN** a user picks a hypothetical winner in the round list at the latest viewing point and reloads with browser storage available
- **THEN** the draft pick is restored without persisting projection preview, the card's what-if score uses the restored draft under the current settings, and the real results and timeline progress are unchanged

#### Scenario: Switch between list and overview
- **WHEN** a user switches between the round list and full bracket
- **THEN** both views reflect the same stage, viewing moment, and draft, and neither view requires horizontal scrolling of the whole page

#### Scenario: Inspect a historical bracket
- **WHEN** the user views a historical moment in the round list or full bracket
- **THEN** the bracket is read-only and the saved draft is preserved

#### Scenario: Find what blocks a matchup
- **WHEN** a Swiss round is blocked or a playoff slot is unresolved
- **THEN** the round view identifies the blocking round and unresolved match count or the feeding match, with a way to navigate to it
