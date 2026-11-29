## ADDED Requirements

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
