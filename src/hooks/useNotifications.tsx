"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { useBandTaskToday } from "@/hooks/useBandTaskToday";
import { useCollection, useDocument } from "@/hooks/useCollection";
import { useBandTasks } from "@/hooks/useTasks";
import { useProjects } from "@/hooks/useProjects";
import {
  notificationPreferencesDoc,
  notificationReadDoc,
  notificationReadsCol,
  noticesCol,
} from "@/lib/firebase/paths";
import {
  DEFAULT_LEAD_DAYS,
  noticeId,
  personalNotices,
  type Notice,
  type UnreadNotice,
} from "@/lib/notifications";
import { useAuth } from "@/providers/AuthProvider";
import { useBand } from "@/providers/BandProvider";

function useNotificationData() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const { activeBandId, can } = useBand();
  const today = useBandTaskToday();
  const { tasks, loading: tasksLoading, error: tasksError } = useBandTasks(activeBandId);
  const projects = useProjects(activeBandId);

  const incomingQuery = useMemo(
    () =>
      activeBandId && uid ? query(noticesCol(activeBandId), where("userId", "==", uid)) : null,
    [activeBandId, uid],
  );
  const receiptsQuery = useMemo(() => (uid ? notificationReadsCol(uid) : null), [uid]);
  const prefsRef = useMemo(() => (uid ? notificationPreferencesDoc(uid) : null), [uid]);
  const incoming = useCollection(incomingQuery);
  const receipts = useCollection(receiptsQuery);
  const prefs = useDocument(prefsRef);
  const leadDays = prefs.data ? prefs.data.leadDays : DEFAULT_LEAD_DAYS;
  const loading =
    incoming.loading || receipts.loading || prefs.loading || tasksLoading || projects.loading;
  const error = incoming.error ?? receipts.error ?? tasksError ?? projects.error ?? prefs.error;

  const items = useMemo<Notice[]>(() => {
    if (!activeBandId || !uid || loading || error) return [];
    const readIds = new Set(receipts.data.map((receipt) => receipt.id));
    const computed = can.editTask
      ? personalNotices({
          bandId: activeBandId,
          userId: uid,
          projects: projects.projects,
          tasks,
          leadDays,
          today,
        })
      : [];
    const recorded: UnreadNotice[] = incoming.data.flatMap<UnreadNotice>((entry) => {
      if (entry.kind === "session_started") {
        return [
          {
            id: noticeId(activeBandId, entry.id),
            kind: entry.kind,
            title: "Gemeinsame Session gestartet",
            detail: "Du wurdest zu einem Timer dazugenommen.",
            href: "/dashboard#timer",
            createdAt: entry.createdAt,
          },
        ];
      }
      if (entry.kind === "payout_recorded") {
        return [
          {
            id: noticeId(activeBandId, entry.id),
            kind: entry.kind,
            title: "Auszahlung als bezahlt markiert",
            detail: "Ein Admin hat deine Auszahlung in Veritrack verbucht.",
            href: null,
            createdAt: entry.createdAt,
          },
        ];
      }
      return [];
    });
    return [...computed, ...recorded]
      .sort(
        (a, b) =>
          (b.createdAt?.getTime() ?? Infinity) - (a.createdAt?.getTime() ?? Infinity) ||
          a.id.localeCompare(b.id),
      )
      .map((item) => ({ ...item, read: readIds.has(item.id) }));
  }, [
    activeBandId,
    can.editTask,
    error,
    incoming.data,
    leadDays,
    loading,
    projects.projects,
    receipts.data,
    tasks,
    today,
    uid,
  ]);

  const markRead = useCallback(
    async (id: string) => {
      if (!uid || !items.some((item) => item.id === id)) return;
      await setDoc(notificationReadDoc(uid, id).withConverter(null), { readAt: serverTimestamp() });
    },
    [items, uid],
  );

  const saveLeadDays = useCallback(
    async (days: number | null) => {
      if (!uid || !prefsRef) throw new Error("Bitte melde dich erneut an.");
      if (days !== null && (!Number.isInteger(days) || days < 0 || days > 30)) {
        throw new Error("Wähle zwischen 0 und 30 Kalendertagen.");
      }
      await setDoc(prefsRef.withConverter(null), { leadDays: days });
    },
    [prefsRef, uid],
  );

  return {
    items,
    loading,
    error,
    preferences: { leadDays },
    unreadCount: items.reduce((sum, item) => sum + Number(!item.read), 0),
    markRead,
    saveLeadDays,
    preferencesLoading: prefs.loading,
    preferencesError: prefs.error,
  };
}

const NotificationsContext = createContext<ReturnType<typeof useNotificationData> | null>(null);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const data = useNotificationData();
  return <NotificationsContext.Provider value={data}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  const value = useContext(NotificationsContext);
  if (!value) throw new Error("NotificationsProvider fehlt.");
  return value;
}
