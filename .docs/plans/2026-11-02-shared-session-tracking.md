---
status: done
created: 2026-11-02
updated: 2026-11-02
base: 78561bf22cf0095f73d8fcacd3b175348976b68b
goal: Dashboard start can take other writers along; stop and discard close every live copy in the session.
---

# Shared session tracking

## Goal

Dashboard start can take other writers along. Each person gets their own time entry. Stop and discard close every still-open copy in that session.

## Inputs

- Plan: Gemeinsames Tracken (user: stop both, trackers only)
- `.docs/rules/firestore-rules-changes.md`
- Learnings: pin settlement fields; adminOnly must filter

## Affected files

- `src/types/models.ts` — `sessionId`, `participantIds` on TimeEntry
- `src/lib/firebase/converters.ts` — read those fields
- `firestore.rules` — companion create, session close/discard
- `firestore.indexes.json` — sessionId + endTime
- `src/lib/permissions.ts` — companion and session-mate mirrors
- `src/lib/data/timeEntries.ts` — start/stop/cancel session
- `src/components/timer/TimerHero.tsx` — companion picker
- `src/components/timer/CompanionPicker.tsx` — new
- `src/components/timer/RunningTimerBar.tsx` — "mit …"
- tests/rules and tests/unit

## Risks / Unknowns

- Companion create with a forged past `startTime` is constrained to ~2 minutes of `request.time`.
- Skipping already-running colleagues rather than stopping them.

## Done criteria

- Solo start unchanged (no sessionId).
- Shared start writes N running entries; stop/discard hits all open copies.
- Viewers cannot be taken along.
- Rules tests cover create-for-other, close, no description edit, no backdated completed copy.
- Unit permissions matrix updated.

## Milestones

### Model and rules

- [x] Fields, converter, index
- [x] Rules + permissions mirror
- [x] Rules and unit tests

### Write path

- [x] startTimer companions + skip busy
- [x] stopTimer / cancelTimer session-wide
- [x] Switching project stops the previous session

### UI

- [x] Companion picker on dashboard idle hero
- [x] Running label in hero and header bar

## Log

- 2026-11-02 16:00 Implementer started from the attached plan.
- 2026-11-02 16:10 Typecheck, lint, unit, rules tests, and production build all pass.
