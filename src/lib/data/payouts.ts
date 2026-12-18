"use client";

import { doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { noticesCol, payoutsCol, timeEntryDoc } from "@/lib/firebase/paths";
import { payoutAmountCents } from "@/lib/money";
import { isPayoutOpenEntry } from "@/lib/payout";
import type { TimeEntry } from "@/types/models";

/** Each 500-write batch includes the payout and the first also includes its notice. */
const MAX_ENTRY_UPDATES_PER_BATCH = 499;

export async function markMemberPaid({
  bandId,
  actorUid,
  userId,
  entries,
  hourlyRateCents,
}: {
  bandId: string;
  actorUid: string;
  userId: string;
  entries: TimeEntry[];
  hourlyRateCents: number;
}): Promise<void> {
  if (hourlyRateCents <= 0) {
    throw new Error("Stundenlohn ist nicht festgelegt.");
  }

  const open = entries.filter((entry) => isPayoutOpenEntry(entry) && entry.userId === userId);
  if (open.length === 0) {
    throw new Error("Keine offenen Stunden zum Auszahlen.");
  }

  for (let offset = 0; offset < open.length;) {
    const firstChunk = offset === 0;
    const capacity = MAX_ENTRY_UPDATES_PER_BATCH - Number(firstChunk);
    const chunk = open.slice(offset, offset + capacity);
    const notificationEntryId = firstChunk ? chunk[0]?.id : undefined;
    const minutes = chunk.reduce((sum, entry) => sum + (entry.duration ?? 0), 0);
    const amountCents = payoutAmountCents(minutes, hourlyRateCents);
    const payoutRef = doc(payoutsCol(bandId));
    const batch = writeBatch(db);

    batch.set(payoutRef.withConverter(null), {
      userId,
      minutes,
      hourlyRateCents,
      amountCents,
      createdAt: serverTimestamp(),
      createdBy: actorUid,
      ...(notificationEntryId ? { notificationEntryId } : {}),
    });

    if (notificationEntryId) {
      batch.set(doc(noticesCol(bandId).withConverter(null), `payout_recorded_${payoutRef.id}`), {
        kind: "payout_recorded",
        userId,
        createdAt: serverTimestamp(),
        sourceId: payoutRef.id,
      });
    }

    for (const entry of chunk) {
      batch.update(timeEntryDoc(bandId, entry.id).withConverter(null), {
        payoutId: payoutRef.id,
      });
    }

    await batch.commit();
    offset += chunk.length;
  }
}
