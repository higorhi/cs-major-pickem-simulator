# localization Specification

## Purpose

Lets every user read and use the simulator in English or Brazilian Portuguese, with numbers and dates formatted the way they expect, and keeps the two languages complete and in sync.

## Requirements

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
Every user-facing text SHALL be available in both languages: page text, buttons, tooltips, screen-reader labels and placeholders, text built at runtime (headlines, notices, timeline, drawer, dialogs, model check, explanations), messages from the shipped-results check and card import, and stage labels from event data. Team names, numbers, source titles and developer errors for a malformed event file are not translated.

#### Scenario: Runtime messages
- **WHEN** an import fails because the cards belong to another event, with Portuguese selected
- **THEN** the error is shown in Portuguese and names the other event

#### Scenario: Stage labels
- **WHEN** Portuguese is selected
- **THEN** stage buttons, the timeline and card notes use the Portuguese stage labels from the event data

### Requirement: Community vocabulary
The Portuguese translation SHALL follow the vocabulary Brazilian CS players use: Pick’Em as “redondo” in running text (the USCG wordmark is a brand and stays as is); Stage, playoffs, Major and finish records (3-0, 0-3) unchanged; series lengths as MD1 / MD3 / MD5; upsets as “zebra”. A glossary in the design fixes these terms.

#### Scenario: Series length
- **WHEN** a Bo3 match is shown with Portuguese selected
- **THEN** it reads “MD3”

#### Scenario: Pick’Em in running text
- **WHEN** the lock note is shown with Portuguese selected
- **THEN** it refers to the user’s Pick’Em as “redondo”

### Requirement: Busted cards
A card SHALL show a “Busted” badge (Portuguese: “Redondo esfolado”) in place of its headline chance once real results at the viewing point make it impossible to pass, regardless of the model: for a Swiss card, right picks plus still-open picks fall below its target (5 by default); for a playoff card, any of the three goals (2+ quarterfinals, 1+ semifinal, champion) is out of reach. Cards that can still pass do not show it.

#### Scenario: Swiss card busted
- **WHEN** real results leave a Swiss card with 2 right picks and 2 still open
- **THEN** the card shows “Busted”, or “Redondo esfolado” in Portuguese

#### Scenario: Still alive
- **WHEN** a Swiss card has 3 right picks and 2 still open
- **THEN** no badge is shown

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
