# Spec Delta

## Purpose

Lets every user read and use the simulator in English or Brazilian Portuguese, with numbers and dates formatted the way they expect, and keeps the two languages complete and in sync.

## ADDED Requirements

### Requirement: Language selector
The header’s top-right controls SHALL include a language chip offering English and Português (Brasil). Choosing a language SHALL update all visible text and formatting immediately, keeping the current event, stage, page, viewing point, cards and open simulations.

#### Scenario: Switching to Portuguese
- **WHEN** the user picks Português (Brasil) while viewing Stage 1 after round 4 on My picks
- **THEN** the page shows Portuguese text and pt-BR number formats, still on Stage 1, after round 4, My picks, with the same cards, and no simulation re-runs

### Requirement: Default and remembered language
On first visit the app SHALL use Portuguese when the browser’s preferred language is Portuguese and English otherwise. The user’s choice SHALL be saved in the browser and used on later visits.

#### Scenario: Brazilian browser
- **WHEN** a friend with a pt-BR browser opens the app for the first time
- **THEN** it opens in Portuguese

#### Scenario: Remembered choice
- **WHEN** the user switches to English and reopens the app the next day
- **THEN** it opens in English

### Requirement: All user-facing text is translated
Every user-facing text SHALL be available in both languages: page text, buttons, tooltips, screen-reader labels and placeholders, text built at runtime (headlines, notices, timeline, drawer, dialogs, model check, explanations), messages produced by data validation and card import, and stage labels from event data. Team names, numbers and source titles are not translated.

#### Scenario: Runtime messages
- **WHEN** an import fails because the cards belong to another event, with Portuguese selected
- **THEN** the error is shown in Portuguese and names the other event

#### Scenario: Stage labels
- **WHEN** Portuguese is selected
- **THEN** stage buttons, the timeline and card notes use the Portuguese stage labels from the event data

### Requirement: Community vocabulary
The Portuguese translation SHALL follow the vocabulary Brazilian CS players use: Pick’Em, Stage, playoffs, Major and finish records (3-0, 0-3) unchanged; series lengths as MD1 / MD3 / MD5; upsets as “zebra”. A glossary in the design fixes these terms.

#### Scenario: Series length
- **WHEN** a Bo3 match is shown with Portuguese selected
- **THEN** it reads “MD3”

### Requirement: Locale formatting
Percentages, decimals, large counts and dates SHALL follow the active language: English “53.3%”, “4.62”, “50,000”, “Nov 27”; Portuguese “53,3%”, “4,62”, “50.000”, “27 de nov.”.

#### Scenario: Headline chance
- **WHEN** a card’s chance is 0.533 and Portuguese is selected
- **THEN** the headline reads “53,3%”

### Requirement: Plurals and placeholders
Translated text SHALL support values inserted by name and singular / plural forms, so counts read naturally in both languages.

#### Scenario: Plural
- **WHEN** one result remains in a round, with Portuguese selected
- **THEN** the drawer says “Falta 1.” rather than a plural form

### Requirement: Translations stay complete
Automated checks SHALL fail when a key exists in one language but not the other, when the placeholders of a key differ between languages, or when UI code contains user-facing English that does not go through translation.

#### Scenario: Missing key
- **WHEN** a new English string is added without its Portuguese entry
- **THEN** `npm test` fails and names the missing key
