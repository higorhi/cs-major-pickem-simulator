# Design

## Context

`js/app/pickem.js` regenerates the Swiss pool and build-mode card markup. Its click and keyboard path and its pointer release path both use `applyDrop`, then synchronously commit accepted changes. The drag path already has a pointer-following ghost. In `js/app/core.js`, `showPage` sets `aria-selected` and section visibility and triggers an existing page entrance. `index.html` has an inline noise-based SVG filter currently used by the header, stage area, and tab bar under a Chromium gate. See `proposal.md` for the variants to compare.

## Goals / Non-Goals

**Goals:** ship the reviewed treatments with real app data and input paths; keep animation state independent of domain state; expose a reusable Canvas sampler and use it on a single decorative surface for now.

**Non-Goals:** renderer rewrite, shader renderer, changes to saved picks or simulation, and changes to non-tab glass surfaces.

## Decisions

### Apply the reviewed defaults

The standalone demos established the two selected treatments: logo travel with a settle, and a 420 ms Canvas pill. Do not recreate the rejected variants in the app. Verify navigation, layout and placement in the integrated UI, where the backdrop can be subtler than the demo grid.

### Animate the accepted Swiss destination, not the commit

For explicit placement, capture source logo geometry before the render (a current tile for click/keyboard, the existing ghost at pointer release for drag). After a successful `applyDrop` and normal commit, resolve the destination by card, zone and position, confirming its team matches. Use the Web Animations API and shared easing for a non-interactive logo overlay when both endpoints are visible, plus a short destination confirmation. If geometry is unavailable, the tile is far away/offscreen, or the browser lacks animation support, use local/static feedback instead of forcing scroll. On an occupied slot, confirm the accepted destination, not both outgoing and incoming tiles. Canceled and invalid drops do nothing. Keep animation cleanup independent of storage and focus; cancel obsolete overlays on rapid placements, scroll, rerender or navigation. Don't replay feedback on odds refresh, Maximize, or other bulk edits. Persistent tile DOM is unnecessary for this feedback.

### Move one decorative pill; keep the text layer stable

Place a non-interactive, accessibility-hidden pill underneath the tab buttons. Use `showPage`'s selection as the source of truth; measure the active button relative to the bar and update the pill on page change and layout changes, including viewport resize and localized label widths. Don't animate initial placement or layout corrections; let rapid switches retarget the pill from its current position. Preserve existing button semantics and page behavior. For reduced motion, snap the pill and use a static slot accent in the builder. Use a 420 ms tab slide, about 250 ms for the click/keyboard transfer, and a quicker snap for drag release. Prefer position/opacity motion rather than animating filter strength.

### Treat lens refraction as an enhancement

Render the existing artwork and orange/blue lighting into an offline-safe Canvas backdrop. Use that same drawing as the visible backdrop and as the source for a small Canvas that resamples a rounded lens with edge-focused offsets. Read only the region around the moving lens; update on movement, viewport changes and scroll, and cache the pixel map by lens size. Keep the tab labels, focus and tint above the lens. Canvas cannot sample intervening HTML, but it does not depend on SVG backdrop-filter support. Retain the current CSS backdrop if artwork cannot be drawn/read, a frosted selection treatment without the Canvas lens, and a solid dark treatment where blur is unavailable. Do not change which other surfaces use their existing filter.

## Risks / Trade-offs

- [The tile appears at the wrong slot or delays the save] → Commit as usual, verify the rendered destination identity and treat the overlay as disposable. Test rapid interactions and keyboard focus.
- [The refraction is subtle on the normal background] → Verify sampling and displacement with the integrated canvas; keep stronger treatment and opt-in surfaces for later review rather than increasing blur or adding a grid to the app.
- [The filter drops frames or washes out labels] → Keep refraction on one small surface, verify contrast at the brightest sample and test scrolling and rapid switching on a phone; roll back to frost if the effect compromises either.

## Migration Plan

No data migration. The refraction layer can be disabled separately from the placement feedback and base selection pill. Review the treatment on the integrated background before extending it to more surfaces.
