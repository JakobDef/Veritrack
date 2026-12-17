---
date: 2026-12-16
tags: [tasks, firestore, transactions, dependencies]
severity: medium
superseded-by: 2026-12-17-client-task-transactions-and-rules.md
applies-to: [backend/task-workflow.mjs, backend/task-workflow.test.mjs]
---

A task dependency edit can look valid against the current graph while a concurrent edit adds the reverse edge. Completion also changes multiple pieces of state together: task status, pending responses, and the completion event.

Keep dependent writes inside the same transaction. Read and update the shared per-band workflow lock so concurrent mutations serialize even when they insert documents absent from earlier reads. Validate dependencies and completion against the transaction's current graph. Close pending responses and record completion in the transaction that changes the status.

Exercise concurrent opposite edges and concurrent completion on the emulator. Assert that one edge succeeds, completion emits one event, and a response submitted after completion is rejected.
