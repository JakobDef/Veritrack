---
date: 2026-08-24
tags: [ui, overflow, absolute, menus, timer, dialog]
severity: medium
applies-to: [src/components/timer/TimerHero.tsx, src/components/timer/ProjectPicker.tsx, src/components/layout/MobileNav.tsx, src/components/layout/BandSwitcher.tsx, src/components/ui/Dialog.tsx, implementer]
---

Two surfaces in the same session hid dropdown options behind a clipping ancestor. The ProjectPicker listbox is `absolute` inside TimerHero's `<section>`. That section used `overflow-hidden` to crop the running-state accent bar to rounded corners, so with several projects only the first few rows were visible. The listbox already had `max-h-64 overflow-y-auto`; that only scrolls if a parent does not clip first.

The mobile BandSwitcher in the "Mehr" sheet is the same class: an absolutely positioned menu inside a dialog body that defaulted to `overflow-y-auto`. Options below the sheet's visible height could not be reached.

Fixes that worked without a portal:

- TimerHero: apply `overflow-hidden` only while the timer is running (the picker is not shown then). Idle tile uses visible overflow.
- Mehr dialog: pass `overflow="visible"` so the switcher can paint outside the sheet.

Next time, do not put `overflow-hidden` or `overflow-auto` on a container that hosts an absolutely positioned menu unless the menu is portaled out or the overflow is gated to a state where the menu is closed. `max-h` plus `overflow-y-auto` on the menu itself does not help if an ancestor clips. When adding a dropdown inside a card, dialog, or sheet, check the ancestor overflow chain before calling the UI done.

The mobile homescreen work replaced the old Mehr overflow workaround. In a short dialog, keep the body scrollable and put the options in its normal flow, with the footer outside the scroll area. Mehr uses the inline band switcher, and the manual time form uses the inline project picker. On mobile, bound the dialog to the visual viewport while the keyboard is open. The layout viewport can keep its full height while the keyboard covers the footer.

Verify with a short viewport and enough options to scroll. Open the picker, choose its last option, then check that the submit button is still in view. A resized browser viewport tests the scrolling layout. Test with the actual on-screen keyboard to verify visual viewport behavior on iOS.
