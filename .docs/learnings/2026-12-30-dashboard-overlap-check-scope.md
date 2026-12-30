---
date: 2026-12-30
tags: [dashboard, time, overlap, forms]
severity: low
applies-to: ["src/app/(app)/dashboard/page.tsx", src/components/time/ManualEntryForm.tsx]
---

The dashboard uses the same recent entries for its preview and for the edit form's overlap check. Reducing the Firestore query limit from six to four would silently remove two entries from validation.

Limit the rendered rows with a slice and pass the full result to `ManualEntryForm`. The check still covers only loaded entries. To verify a shorter preview, edit the oldest visible entry so it overlaps the first hidden one and confirm that the form rejects the edit.
