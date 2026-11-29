# app-layout Specification

## Purpose

Defines the page structure, what lives on each page, how pages are addressed, and the visual theme, so the app reads top-down as event → stage → moment → page.

## Requirements

### Requirement: Top-down structure
The page SHALL be ordered: header (CS2 logo, app name, event, ranking chip, Model shortcut), stage switcher, stage timeline, page tabs, page content. Page tabs SHALL be below the stage switcher and timeline.

#### Scenario: Reading order
- **WHEN** the app opens
- **THEN** the stage switcher and timeline appear above the page tabs, and switching pages does not move them

### Requirement: Four pages per stage
Each stage SHALL have the pages My picks (default), Bracket, Odds and Model lab.

#### Scenario: Default page
- **WHEN** the user opens a stage without a page in the URL
- **THEN** My picks is shown

### Requirement: My picks page
My picks SHALL hold the cards, the team pool (build mode only), Add card, the target and the collapsed ranking-dependence verdict with its chart.

#### Scenario: Ranking verdict
- **WHEN** two complete cards exist
- **THEN** My picks shows a one-line verdict such as “Card A leads at every VRS weight”, and expanding it shows the chart

### Requirement: Bracket page
Bracket SHALL hold the bracket at the viewing point, favorites / sampled draw, what-if pins, the bracket shortcut for real results and each card’s what-if score.

#### Scenario: What-if draw
- **WHEN** the user rolls a sampled draw
- **THEN** the bracket and each card’s what-if score update on the Bracket page

### Requirement: Odds page
Odds SHALL hold the finish odds (round odds for the playoffs), the insights, the ranking-sensitivity chart and, for finished stages, the model check.

#### Scenario: Finished stage
- **WHEN** a finished stage is viewed on Odds
- **THEN** the model check is shown below the finish odds

### Requirement: Model lab page
Model lab SHALL hold the Upsets level, ranking trust (“Odds from”), bracket count and seed, team adjustments, ratings, head-to-head (slider, matchup check, matrix), raw scales and the ranking-bias explainer.

#### Scenario: Settings in one place
- **WHEN** the user wants to change the Upsets level
- **THEN** it is on the Model lab page, reachable from the header’s Model shortcut

#### Scenario: Ranking chip
- **WHEN** the user clicks the header’s ranking chip
- **THEN** a small menu changes the “Odds from” view used by every page

### Requirement: URLs and old links
The URL SHALL encode event, stage and page (`picks`, `bracket`, `odds`, `model`). Old page names SHALL map to the new ones: `scenario` → `bracket`, `lab` → `model`.

#### Scenario: Old link
- **WHEN** the user opens `#singapore-2026/stage-1/lab`
- **THEN** Stage 1 opens on Model lab and the URL is rewritten to `#singapore-2026/stage-1/model`

### Requirement: Short help
Explanations SHALL appear as “?” tips next to the thing they explain, with at most one short sentence of visible text per section.

#### Scenario: Help on demand
- **WHEN** the user hovers or focuses a “?” tip
- **THEN** the explanation appears and disappears when they leave

### Requirement: Group branding
The header SHALL show the group’s “USCG” wordmark (Us Cara Gaming) with “Pick’Em Simulator”, centred, in an embedded retro-futuristic typeface with a synthwave chrome-and-neon treatment; the page title SHALL read “USCG Pick’Em Simulator”.

#### Scenario: Header
- **WHEN** the app opens on a wide screen
- **THEN** the USCG wordmark sits in the centre of the header, between the event on the left and the controls on the right

### Requirement: Visual theme
The app SHALL use the CS2 logo in the header, a heavily blurred and darkened background image with an orange and blue glow, and translucent “glass” panels (background blur, light edge) that keep text contrast at WCAG AA. Browsers without background-blur support SHALL get solid dark panels. All theme assets SHALL be embedded in the single-file bundle.

#### Scenario: Offline bundle
- **WHEN** the bundled file is opened with the network disabled
- **THEN** the logo, background and team logos all display

#### Scenario: No backdrop blur
- **WHEN** the browser does not support backdrop blur
- **THEN** panels are opaque dark surfaces and text stays readable

### Requirement: Glass page-tab selection
The page tabs SHALL use a distinct glass selection pill. The active tab and focus indicator SHALL remain clear, with labels meeting WCAG AA contrast even when backdrop refraction or blur is unavailable.

#### Scenario: Switch displayed page
- **WHEN** a different page becomes active through a tab or another existing navigation control
- **THEN** the pill follows the active tab without delaying the page change or obscuring labels or focus

#### Scenario: Reduced motion
- **WHEN** the selected page changes with reduced motion enabled
- **THEN** the pill indicates the new selection immediately without sliding

#### Scenario: No backdrop effects
- **WHEN** the browser cannot render live backdrop refraction or blur
- **THEN** the selected tab remains clearly distinguishable with a non-refractive treatment, using a solid dark surface if blur is unavailable
