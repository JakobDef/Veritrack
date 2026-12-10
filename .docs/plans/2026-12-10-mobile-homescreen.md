---
status: done
created: 2026-12-10
updated: 2026-12-10
base: 33ff2a813b6a9bce6b718f3a724f557203e88bda
goal: Make Veritrack launch from the home screen and improve mobile timer, navigation, and form ergonomics.
---

## Goal

Make Veritrack launch from the home screen and improve mobile timer, navigation, and form ergonomics.

## Inputs

- AGENTS.md, the plan protocol, and the verification rule.
- The overflow learning for the timer project picker and the band switcher in the mobile menu.
- The existing Veritrack mark and mobile navigation, Next.js manifest and app icon conventions, and the bundled Progressive Web Apps guide.

## Affected files

- `src/app/manifest.ts` or `src/app/manifest.webmanifest` declares the app name, scope, start URL, standalone mode, and home screen icons.
- `public/icons/` holds icon variants derived from the existing Veritrack mark.
- `src/app/layout.tsx` links the Apple touch icon and opts into safe-area-aware layout.
- `src/app/(app)/layout.tsx`, `src/app/globals.css`, and `src/components/layout/MobileNav.tsx` account for screen insets and expose mobile installation instructions.
- Shared dialog, input, and timer components receive focused changes where needed for the mobile workflows.

## Risks / Unknowns

- Home screen installation uses browser-specific UI. Verify manifest and icon responses and report actual device coverage.
- Native keyboards change the visible viewport. Keep long dialog content scrollable and the submit action reachable, and preserve the band switcher and project picker overflow behavior.
- Keep the dashboard timer immediately accessible. Treat push as a later task.

## Done criteria

The delivered app has valid standalone installation metadata and branded icons, provides accessible mobile installation guidance, and keeps dashboard, navigation, and form controls reachable on narrow screens. Verification results and device-specific limitations are recorded.

## Milestones

### Homescreen

Veritrack launches as a branded standalone app.

- [x] Add app manifest, branded Android and Apple icon assets, and the root metadata.
- [x] Add platform-appropriate installation guidance in the mobile menu and hide it in standalone mode.

### Mobile interaction

Core flows work in a narrow mobile viewport.

- [x] Apply safe-area spacing and tune touch targets across mobile navigation and timer controls.
- [x] Verify and improve dialog scrolling and focus while preserving picker access.

### Verification

Run the repo checks and exercise the mobile presentation.

- [x] Run typecheck, lint, build, unit tests, and Firestore rules tests in the documented order.
- [x] Validate the served manifest and icon responses and smoke-test mobile installation guidance, timer controls, and dialog interaction. Record device and browser coverage.

## Log

- 2026-12-10 15:00 Used an inline band switcher inside the scrollable mobile dialog to keep every band reachable on short viewports. The desktop switcher still opens upward, and the dashboard project picker keeps visible overflow.
- 2026-12-10 15:10 Review added installation guidance to the touch-device sidebar and moved the manual-entry project list into the dialog flow so scrolling can reach it.
- 2026-12-10 09:18 Chromium passed the manifest and PNG checks, signup, band creation, timer start and stop, iPhone and tablet installation guidance, and selecting the eighth project in a 390 by 350 dialog with the submit button visible. Physical-device installation and software keyboard behavior remain unverified.
- 2026-12-10 09:18 Typecheck, lint, production build, all 119 unit tests, and all 93 Firestore rules tests passed.

## Completion

Veritrack serves standalone installation metadata and branded home screen icons. Phone and tablet users can find installation guidance in the navigation. Mobile timer controls, safe areas, and scrollable dialogs support the core time-tracking workflows.
