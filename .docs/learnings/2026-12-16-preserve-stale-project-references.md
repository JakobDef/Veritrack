---
date: 2026-12-16
tags: [projects, firestore, forms, references]
severity: medium
applies-to: [firestore.rules, src/components/projects/ProjectForm.tsx, src/components/projects/ProjectCard.tsx, src/lib/projectOwner.ts]
---

A project can keep an owner ID after a member leaves or loses assignment eligibility, and a category ID after its category is deleted. Validating every reference on every edit can block a rename on an otherwise valid project. Defaulting an unresolved form value to null can silently clear the reference on save.

Keep the stored value in the form until the user clears or replaces it. On create or when an ID changes, check the target in the project's band and enforce current eligibility. Permit unchanged IDs during unrelated edits and permit explicit clearing. In the UI, show a stale reference only after its lookup resolves. Keep loading and lookup errors distinct from confirmed absence.

Cover both sides in rules tests. An existing project with a stale reference can still be renamed, while assigning that same stale ID to another project is rejected.
