---
date: 2026-12-17
tags: [tasks, deadlines, timezone, firestore]
severity: medium
applies-to: [src/lib/taskDates.ts, src/lib/firebase/converters.ts, tests/unit/taskDates.test.ts]
---

A task deadline is a calendar day. When viewers use different device time zones, a local midnight comparison can mark the same task overdue at different times. Normalize legacy task timestamps using the Europe/Vienna calendar on read. Store newly selected days at noon UTC, and use UTC when formatting or filling an input from that normalized value. Determine today's day in Europe/Vienna before comparing it to the deadline.

Test shortly before and after the band's midnight in winter and summer. Keep viewer-local time-entry buckets on their existing date helpers when changing task deadline behavior.
