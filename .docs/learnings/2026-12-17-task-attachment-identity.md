---
date: 2026-12-17
tags: [tasks, attachments, firestore, storage]
severity: medium
applies-to: [supabase/functions/task-attachments/access.mjs, supabase/functions/task-attachments/index.mjs]
---

A task path can be reused after deletion. If private attachment records are scoped only by path, the recreated task can inherit old files. Use the Firestore REST document's server-owned `createTime` as the task generation and resolve access from the verified caller and the actual Firestore document. A client-writable `createdAt` field cannot identify a generation.

Scope attachment metadata and ready-file operations by verified task path and generation. Recheck the generation after upload before exposing a file. Keep cleanup able to retry private storage removals when a task disappears mid-upload or a removal fails.
