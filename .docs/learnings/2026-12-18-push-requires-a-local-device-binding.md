---
date: 2026-12-18
tags: [push, service-worker, auth, cache-storage]
severity: medium
applies-to: [public/push-sw.js, src/lib/data/pushDevices.ts, src/providers/AuthProvider.tsx]
---

A queued push can reach the service worker after logout, including when the client cannot reach Firestore to remove the device registration. Bind delivery to the active registration with an opaque device ID stored in a dedicated CacheStorage entry. The service worker can read that entry without a running page and displays a notification only when the payload ID matches. Missing or unreadable local state suppresses display.

On logout or disable, clear the local binding before attempting remote unregister and subscription cleanup. Test a delayed push after offline logout and after another account registers on the same installation. Both should suppress the previous binding, while a push matching the new registration should display.
