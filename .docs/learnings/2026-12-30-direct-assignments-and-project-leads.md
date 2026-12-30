---
date: 2026-12-30
tags: [tasks, projects, firestore, notifications, security-rules]
severity: medium
applies-to: [firestore.rules, src/lib/data/tasks.ts, src/lib/taskAssignments.ts, src/lib/projectOwner.ts, supabase/functions/send-web-push/events.mjs]
---

Task graph consistency remains a client transaction check. Firestore rules protect direct assignments. Missing and pending responses count as assigned. Historical declined and closed assignments stay inactive. Preserve historical responses on edits and test removal followed by reassignment in a separate save.

For each newly assigned teammate on open work, write `serverTimestamp()` to `assignmentNoticeKeys[uid]`. Rules bind new values to `request.time`. Keep retained values unchanged so ordinary edits cannot trigger another push. Never infer assignment time from a task edit or a legacy UUID.

Use `ownerIds` even when empty. Fall back to `ownerId` only when the list is absent and mirror the first lead or null on writes. Check every lead for deadline notices. The seven-lead limit reserves Firestore rule lookups for the category and actor. Leadership grants no additional permissions.
