"use client";

import {
  addDoc,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { noticesCol, timeEntriesCol, timeEntryDoc } from "@/lib/firebase/paths";
import { entryDescriptionError, entryRangeError, toMinutes } from "@/lib/time";

export class TimeEntryError extends Error {}

export type StartTimerInput = {
  projectId: string | null;
  taskId?: string | null;
  description: string;
  /** Other people to give a live copy. Self is ignored; anyone already tracking is skipped. Viewers are rejected by rules. */
  companionUserIds?: string[];
};

export type StartTimerResult = {
  id: string;
  skippedUserIds: string[];
};

/**
 * Starts a timer. Project is optional (`null` = unassigned); description is
 * required (trimmed non-empty). Optional companions each get their own running
 * copy in the same session. Anyone already tracking is skipped, not stopped.
 *
 * Any timer already running for this user is stopped first, and if that timer
 * was a session the other copies stop too. That is what makes "switch to
 * another project" a single click, and it is also the single-running-timer
 * guard: the rules cannot express "this user has no other open entry" without
 * a denormalized field plus a non-atomic second write, so the invariant is
 * enforced here instead. Worst case (two devices starting at the same instant)
 * is two open entries, which the history screen lets the user fix.
 */
export async function startTimer(
  bandId: string,
  userId: string,
  input: StartTimerInput,
): Promise<StartTimerResult> {
  const description = requireDescription(input.description);

  await stopAllRunningTimers(bandId, userId);

  const wanted = [...new Set((input.companionUserIds ?? []).filter((id) => id && id !== userId))];
  const busyIds = wanted.length > 0 ? await runningUserIds(bandId) : new Set<string>();
  const skippedUserIds = wanted.filter((id) => busyIds.has(id));
  const taken = wanted.filter((id) => !busyIds.has(id));

  const sessionId = taken.length > 0 ? crypto.randomUUID() : null;
  const participantIds = sessionId ? [userId, ...taken] : [];

  const payload = {
    projectId: input.projectId,
    taskId: input.taskId ?? null,
    description,
    // serverTimestamp() keeps every member's entries on one clock, so a device
    // with a skewed clock cannot shift the whole band's statistics.
    startTime: serverTimestamp(),
    endTime: null,
    duration: null,
    createdAt: serverTimestamp(),
    payoutId: null,
    sessionId,
    participantIds,
    sessionStartedBy: sessionId ? userId : null,
    sessionStartedAt: sessionId ? serverTimestamp() : null,
  };

  const col = timeEntriesCol(bandId).withConverter(null);
  const hostRef = doc(col);
  const batch = writeBatch(db);
  batch.set(hostRef, { ...payload, userId });
  const notices = noticesCol(bandId).withConverter(null);
  const copies = taken.map((companionId) => ({ companionId, ref: doc(col) }));

  function addNotice(target: ReturnType<typeof writeBatch>, copy: (typeof copies)[number]) {
    target.set(doc(notices, `session_started_${copy.ref.id}`), {
      kind: "session_started",
      userId: copy.companionId,
      createdAt: serverTimestamp(),
      sourceId: copy.ref.id,
    });
  }

  // Each notice requires a rules lookup of its source copy. Keep large
  // sessions off that combined access budget so notices cannot block tracking.
  const atomicNotices = copies.length <= 6;
  for (const copy of copies) {
    batch.set(copy.ref, { ...payload, userId: copy.companionId });
    if (atomicNotices) addNotice(batch, copy);
  }
  await batch.commit();

  if (!atomicNotices) {
    for (let offset = 0; offset < copies.length; offset += 6) {
      const noticeBatch = writeBatch(db);
      for (const copy of copies.slice(offset, offset + 6)) addNotice(noticeBatch, copy);
      void noticeBatch
        .commit()
        .catch(() => console.warn("Session notifications could not be saved."));
    }
  }

  return { id: hostRef.id, skippedUserIds };
}

/** Closes this running entry and, if it is a session, every other open copy. */
export async function stopTimer(
  bandId: string,
  entry: { id: string; startTime: Date; sessionId: string | null },
): Promise<void> {
  const endTime = new Date();
  if (!entry.sessionId) {
    await updateDoc(timeEntryDoc(bandId, entry.id).withConverter(null), {
      endTime,
      duration: toMinutes(entry.startTime, endTime),
    });
    return;
  }

  const snap = await sessionOpenDocs(bandId, entry.sessionId);
  if (snap.empty) {
    await updateDoc(timeEntryDoc(bandId, entry.id).withConverter(null), {
      endTime,
      duration: toMinutes(entry.startTime, endTime),
    });
    return;
  }

  const batch = writeBatch(db);
  for (const docSnap of snap.docs) {
    batch.update(docSnap.ref.withConverter(null), {
      endTime,
      duration: toMinutes(docSnap.data().startTime, endTime),
    });
  }
  await batch.commit();
}

/** Discards this running entry and any still-open session copies. */
export async function cancelTimer(
  bandId: string,
  entry: { id: string; sessionId: string | null },
): Promise<void> {
  if (!entry.sessionId) {
    await deleteDoc(timeEntryDoc(bandId, entry.id));
    return;
  }
  const snap = await sessionOpenDocs(bandId, entry.sessionId);
  if (snap.empty) {
    await deleteDoc(timeEntryDoc(bandId, entry.id));
    return;
  }
  const batch = writeBatch(db);
  for (const docSnap of snap.docs) {
    batch.delete(docSnap.ref);
  }
  await batch.commit();
}

async function stopAllRunningTimers(bandId: string, userId: string): Promise<void> {
  const snap = await getDocs(
    query(timeEntriesCol(bandId), where("userId", "==", userId), where("endTime", "==", null)),
  );
  const seenSessions = new Set<string>();
  await Promise.all(
    snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const sessionId =
        typeof data.sessionId === "string" && data.sessionId ? data.sessionId : null;
      if (sessionId) {
        if (seenSessions.has(sessionId)) return Promise.resolve();
        seenSessions.add(sessionId);
        return stopTimer(bandId, { id: docSnap.id, startTime: data.startTime, sessionId });
      }
      const endTime = new Date();
      return updateDoc(docSnap.ref.withConverter(null), {
        endTime,
        duration: toMinutes(data.startTime, endTime),
      });
    }),
  );
}

async function runningUserIds(bandId: string): Promise<Set<string>> {
  const snap = await getDocs(query(timeEntriesCol(bandId), where("endTime", "==", null)));
  return new Set(snap.docs.map((docSnap) => docSnap.data().userId).filter(Boolean));
}

function sessionOpenDocs(bandId: string, sessionId: string) {
  return getDocs(
    query(
      timeEntriesCol(bandId),
      where("sessionId", "==", sessionId),
      where("endTime", "==", null),
    ),
  );
}

export type ManualEntryInput = {
  projectId: string | null;
  taskId?: string | null;
  description: string;
  startTime: Date;
  endTime: Date;
};

/** Retroactive entry for a rehearsal or gig that nobody tracked live. */
export async function createManualEntry(
  bandId: string,
  userId: string,
  input: ManualEntryInput,
): Promise<string> {
  validateRange(input.startTime, input.endTime);
  const description = requireDescription(input.description);
  const ref = await addDoc(timeEntriesCol(bandId).withConverter(null), {
    userId,
    projectId: input.projectId,
    taskId: input.taskId ?? null,
    description,
    startTime: input.startTime,
    endTime: input.endTime,
    duration: toMinutes(input.startTime, input.endTime),
    createdAt: serverTimestamp(),
    payoutId: null,
    sessionId: null,
    participantIds: [],
  });
  return ref.id;
}

export async function updateEntry(
  bandId: string,
  entryId: string,
  input: Partial<ManualEntryInput>,
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (input.projectId !== undefined) payload.projectId = input.projectId;
  if (input.taskId !== undefined) payload.taskId = input.taskId;
  if (input.description !== undefined) {
    payload.description = requireDescription(input.description);
  }

  if (input.startTime && input.endTime) {
    validateRange(input.startTime, input.endTime);
    payload.startTime = input.startTime;
    payload.endTime = input.endTime;
    payload.duration = toMinutes(input.startTime, input.endTime);
  }

  if (Object.keys(payload).length === 0) return;
  await updateDoc(timeEntryDoc(bandId, entryId).withConverter(null), payload);
}

export async function deleteEntry(bandId: string, entryId: string): Promise<void> {
  await deleteDoc(timeEntryDoc(bandId, entryId));
}

function validateRange(startTime: Date, endTime: Date): void {
  const message = entryRangeError(startTime, endTime);
  if (message) throw new TimeEntryError(message);
}

function requireDescription(description: string): string {
  const message = entryDescriptionError(description);
  if (message) throw new TimeEntryError(message);
  return description.trim();
}
