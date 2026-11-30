# Spec Delta

## Purpose

Lets users browse the Major field, dated published global rankings and verified event lineups independently of the simulation model.

## ADDED Requirements

### Requirement: Stage and Major team scopes
Teams SHALL default to the resolved selected-stage field and offer an All Major teams scope for the selected event. The scope SHALL NOT change the selected stage, replay point, or seeded order. When the field is unresolved, Teams SHALL explain that it is pending and offer the All Major teams list without inferring qualifiers.

#### Scenario: Switch stages with Teams open
- **WHEN** the user switches stages while browsing the stage scope
- **THEN** Teams stays open and shows the newly selected stage’s resolved field or a pending message, without showing stale rows

#### Scenario: Before qualification settles
- **WHEN** the user opens Teams for an unresolved stage
- **THEN** All Major teams is available and lists the event’s teams once each, without presenting them as stage qualifiers

### Requirement: Published global ranking editions
Teams SHALL show each team’s published global VRS and HLTV ranks and points, with dates and sources. Both scopes SHALL use the same editions throughout the Major: the global VRS edition used for invites and the HLTV global edition with the closest publication date to that VRS edition before the Major opens (earlier date wins a tie). Missing or unverified ranks and unavailable points SHALL be represented by a dash, independently of each other.

#### Scenario: Global rank survives filtering
- **WHEN** a team whose published rank is #18 has the highest points in the selected stage
- **THEN** the team is shown as #18, not #1, and changing the sort, scope or selected stage does not change either edition or the ranks and points of teams that remain visible

#### Scenario: Choose the closest HLTV edition
- **WHEN** dated HLTV editions exist equally far before and after the VRS invite snapshot and both precede the Major opening
- **THEN** Teams uses and cites the earlier HLTV edition in both scopes

#### Scenario: Partial or missing data
- **WHEN** one system’s rank is unverified but its edition and points are known, or the model cannot run because the stage’s ratings are incomplete
- **THEN** Teams retains verified cells, names and row details, shows a dash for unavailable cells, and does not substitute another edition or a computed rank

### Requirement: Sort by published ranking system
Teams SHALL support sorting by VRS or HLTV. Within the chosen system, sort by published rank ascending with missing ranks last; break ties and order unranked rows by known points descending, with missing points last, then by a deterministic team key. Sorting SHALL NOT change inputs to the simulator.

#### Scenario: Known points but no published rank
- **WHEN** a team has more points than a ranked team but its published rank is unknown
- **THEN** it sorts after the ranked team and still shows its points and a dash for rank

### Requirement: Sourced Major lineup disclosure
Every team SHALL have an expandable tile with its verified Major registration as a dated snapshot, source links and an explicit label for any confirmed stand-in. If verification is incomplete, the tile SHALL state that no verified lineup is available rather than substituting a current roster, a ranking-page lineup or rumored players.

#### Scenario: A stand-in is confirmed
- **WHEN** the user expands a row with a sourced event registration and confirmed stand-in
- **THEN** the lineup identifies the stand-in and cites the dated registration and any separate confirmation

#### Scenario: Offline or missing odds
- **WHEN** the standalone HTML runs without a network or model odds are unavailable
- **THEN** bundled rankings, names, verified lineups, source labels and unavailable states remain readable; external links are references only

### Requirement: Read-only stage model strength
Expanded tiles SHALL keep stage-relative Elo equivalents in a distinct read-only **Model strength** section, labeled for the selected stage and separate from published rank and points. Show VRS-only and HLTV-only signal equivalents only for members of that stage when its model is ready. Editing adjustments SHALL remain in Model Lab; roster and ranking metadata SHALL NOT alter model inputs or seeding.

#### Scenario: Browse beyond the active field
- **WHEN** the user expands a team outside the selected stage, or opens any row when model odds are unavailable
- **THEN** the team’s lineup disclosure still works and no model strength is fabricated

### Requirement: Responsive and localized team browsing
Teams SHALL support keyboard operation of scope, sorting, source links and tile expansion, retain focus on the disclosure when toggled, and keep both systems’ data readable without page-wide horizontal overflow on phones. Interface text, dates, numbers and accessible labels SHALL follow English and Brazilian Portuguese conventions.

#### Scenario: Scan the Teams grid
- **WHEN** the Teams grid is viewed on a wide screen
- **THEN** each full row displays four large logo tiles with always-visible team names and both global ranks, and hover or keyboard focus reveals a lineup preview over the blurred logo

#### Scenario: Open full team details on a phone
- **WHEN** the user taps a tile on a phone
- **THEN** the tile expands to show points, roster and sources without requiring hover

#### Scenario: Change language with a lineup open
- **WHEN** the user switches to Brazilian Portuguese with an expanded row
- **THEN** the same scope, order and open team remain while labels, dates and numbers update without recalculating odds
