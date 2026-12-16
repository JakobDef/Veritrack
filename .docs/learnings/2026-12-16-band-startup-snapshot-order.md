---
date: 2026-12-16
tags: [startup, firestore, bands, listeners]
severity: medium
applies-to: [src/providers/BandProvider.tsx, src/hooks/useCollection.ts, src/components/layout/BandStartupStatus.tsx]
---

On startup, a cached Firestore snapshot can be empty or stale, and a snapshot with pending writes is provisional. Wait for a server-confirmed snapshot before acting on missing profiles or membership. Listen for metadata changes because confirmation can arrive without a change in document content. If confirmation stalls, offer retry feedback and keep waiting eligible to recover when confirmation arrives.

Creating a second band reproduced a separate ordering race. The write promise resolved before the profile listener confirmed the new band ID. Selection briefly fell back to the first band, and persisting that fallback could overwrite the user's explicit new choice. Store the explicit choice and restart confirmation if the confirmed profile has yet to include that ID. Let the confirmed profile and active membership gate the actual band context.

Verify creation or joining while an earlier band is already selected. A first-band-only test cannot catch the fallback overwriting the new choice.
