---
date: 2026-12-18
tags: [notifications, timer, firestore, security-rules]
severity: medium
applies-to: [src/lib/data/timeEntries.ts, firestore.rules]
---

An inbox notice validated against a session entry adds a source-document lookup to the timer batch. Count Firestore rules document accesses across the whole batch as well as per write. A batch can fit the write-count limit and still exceed the rules access budget as companions increase.

Veritrack writes notices atomically with small sessions. For larger sessions, commit the timer copies first, then write notices in small follow-up batches so a notice failure cannot block tracking. Keep the notice ID deterministic and validate its recipient and actor against the source entry in either path.

When modifying these rules, check a small session and one above the inline notice threshold. Verify that every timer copy still starts and that the notices remain bound to the intended recipients.
