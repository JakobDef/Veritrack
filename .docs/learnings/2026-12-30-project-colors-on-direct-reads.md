---
date: 2026-12-30
tags: [projects, categories, colors, timer]
severity: low
applies-to: [src/lib/categoryColors.ts, src/hooks/useProjects.ts, src/lib/firebase/converters.ts, "src/app/(app)/projects/[projectId]/page.tsx"]
---

`projectConverter` returns a neutral color because the project document alone cannot resolve the current category color. `useProjects` joins the category map. Direct document readers such as the project detail page must call `projectColor(project.categoryId, colors)` with the live map from `useCategories` or they will always show gray.

Check a category color change in both the project list and detail view without saving the project. Missing categories use gray, while existing categories without a stored color get a stable fallback from their ID. Keep the timer picker usable while categories load or fail.
