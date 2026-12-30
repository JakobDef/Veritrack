---
date: 2026-12-17
tags: [tasks, firestore, transactions, dependencies, security-rules]
severity: medium
superseded-by: 2026-12-30-direct-assignments-and-project-leads.md
applies-to: [firestore.rules, src/lib/data/tasks.ts, tests/rules/escalation.test.ts]
---

The client-only workflow allows arbitrary dependency graphs and gives users a way to resolve cycles in the UI. A client transaction coordinates supported app writes. Only Firestore rules constrain direct SDK writes, so graph behavior in the UI carries no authorization guarantee.

An assigned member's missing response entry can represent a pending invitation. Preserve the distinction from a legacy assignment without response tracking. The rules must check that the caller is still assigned, the task is open, and the previous response is pending before allowing a change limited to the caller's own response. On general task edits, preserve existing responses for retained assignees so removing an accepted or declined response cannot recreate a pending invitation.
