"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useStartupTiming } from "@/hooks/useStartupTiming";
import { useAuth } from "./AuthProvider";
import { useCollection, useDocument, type Async } from "@/hooks/useCollection";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { bandDoc, memberDoc, membersCol, userDoc } from "@/lib/firebase/paths";
import { ensureUserProfile, removeBandFromUser } from "@/lib/data/users";
import * as perms from "@/lib/permissions";
import type { Band, BandMember, UserProfile } from "@/types/models";

const ACTIVE_BAND_KEY = "veritrack:activeBandId";

type BandContextValue = {
  profile: UserProfile | null;
  /** Bands the user belongs to, from `users/{uid}.bandIds`. */
  bandIds: string[];
  activeBandId: string | null;
  setActiveBandId: (bandId: string | null) => void;
  band: Band | null;
  /** The current user's member document in the active band. */
  member: BandMember | null;
  members: BandMember[];
  membersLoading: boolean;
  membersError: Async<BandMember[]>["error"];
  loading: boolean;
  startupStage: "auth" | "profile" | "band" | "membership" | null;
  startupError: string | null;
  retryStartup: () => void;
  /** True once auth and the profile have resolved and the user is in no band. */
  hasNoBand: boolean;
  can: {
    manageBand: boolean;
    manageMembers: boolean;
    createProject: boolean;
    editProject: boolean;
    deleteProject: boolean;
    editTask: boolean;
    trackTime: boolean;
    isAdmin: boolean;
    isViewer: boolean;
  };
};

const BandContext = createContext<BandContextValue | null>(null);

export function BandProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const retryStartup = useCallback(() => setAttempt((previous) => previous + 1), []);
  const [storedBandId, storeBandId] = useLocalStorage(
    user ? `${ACTIVE_BAND_KEY}:${user.uid}` : null,
  );
  const [legacyBandId] = useLocalStorage(ACTIVE_BAND_KEY);
  const profileRef = useMemo(() => (user ? userDoc(user.uid) : null), [user]);
  const options = { requireServer: true, attempt };
  const profileState = useDocument(profileRef, options);
  const profile = profileState.data;
  const [failedCreation, setFailedCreation] = useState<{ uid: string; attempt: number } | null>(
    null,
  );
  const missingProfile = !!user && !profileState.loading && !profileState.error && !profile;
  useEffect(() => {
    if (!user || !missingProfile) return;
    let cancelled = false;
    void ensureUserProfile(user).catch(() => {
      if (!cancelled) setFailedCreation({ uid: user.uid, attempt });
    });
    return () => {
      cancelled = true;
    };
  }, [user, missingProfile, attempt]);
  const bandIds = useMemo(() => profile?.bandIds ?? [], [profile]);

  const setActiveBandId = useCallback(
    (id: string | null) => {
      // A create/join write can finish before the profile listener receives its
      // confirmation. Recheck instead of persisting the old fallback over it.
      if (id && !bandIds.includes(id)) retryStartup();
      storeBandId(id);
    },
    [bandIds, retryStartup, storeBandId],
  );

  // Only the account-scoped hint may start speculative reads. The legacy shared
  // preference is considered only after checking this user's confirmed profile.
  const preferred = storedBandId ?? legacyBandId;
  const selected = preferred && bandIds.includes(preferred) ? preferred : (bandIds[0] ?? null);
  const hint = storedBandId && !storedBandId.includes("/") ? storedBandId : null;
  const candidate = profileState.loading ? hint : selected;
  const bandRef = useMemo(() => (candidate ? bandDoc(candidate) : null), [candidate]);
  const memberRef = useMemo(
    () => (candidate && user ? memberDoc(candidate, user.uid) : null),
    [candidate, user],
  );
  const bandState = useDocument(bandRef, options);
  const memberState = useDocument(memberRef, options);
  useStartupTiming("profile", profileState.loading, user?.uid);
  useStartupTiming("band", bandState.loading, candidate);
  useStartupTiming("membership", memberState.loading, candidate);

  const activeBandId =
    selected &&
    bandState.data?.id === selected &&
    memberState.data?.id === user?.uid &&
    perms.canReadBand(memberState.data)
      ? selected
      : null;
  const band = activeBandId ? bandState.data : null;
  const member = activeBandId ? memberState.data : null;

  useEffect(() => {
    if (activeBandId && activeBandId !== storedBandId) storeBandId(activeBandId);
  }, [activeBandId, storedBandId, storeBandId]);

  const membersQuery = useMemo(
    () => (activeBandId ? membersCol(activeBandId) : null),
    [activeBandId],
  );
  const {
    data: members,
    loading: membersLoading,
    error: membersError,
  } = useCollection(membersQuery);

  let startupStage: BandContextValue["startupStage"] = null;
  let startupError: string | null = null;
  if (authLoading) startupStage = "auth";
  else if (
    missingProfile &&
    failedCreation &&
    failedCreation.uid === user?.uid &&
    failedCreation.attempt === attempt
  )
    startupError = "Dein Profil konnte nicht angelegt werden.";
  else if (profileState.error) startupError = "Dein Profil konnte nicht geladen werden.";
  else if (user && (profileState.loading || !profile)) startupStage = "profile";
  else if (selected && (bandState.error || memberState.error)) {
    startupError = "Der Zugriff auf die Band konnte nicht bestätigt werden.";
  } else if (bandState.loading) startupStage = "band";
  else if (memberState.loading) startupStage = "membership";
  else if (selected && !activeBandId) startupError = "Diese Band ist nicht mehr verfügbar.";
  const loading = startupStage !== null;
  const hasNoBand = !!user && !!profile && bandIds.length === 0;

  const value = useMemo<BandContextValue>(
    () => ({
      profile,
      bandIds,
      activeBandId,
      setActiveBandId,
      band,
      member,
      members,
      membersLoading,
      membersError,
      loading,
      startupStage,
      startupError,
      retryStartup,
      hasNoBand,
      can: {
        manageBand: perms.canManageBand(member),
        manageMembers: perms.canManageMembers(member),
        createProject: perms.canCreateProject(member),
        editProject: perms.canEditProject(member),
        deleteProject: perms.canDeleteProject(member),
        editTask: perms.canEditTask(member),
        trackTime: perms.canTrackTime(member),
        isAdmin: perms.isAdmin(member),
        isViewer: perms.isViewer(member),
      },
    }),
    [
      profile,
      bandIds,
      activeBandId,
      setActiveBandId,
      band,
      member,
      members,
      membersLoading,
      membersError,
      loading,
      startupStage,
      startupError,
      retryStartup,
      hasNoBand,
    ],
  );

  return (
    <BandContext.Provider value={value}>
      {user
        ? bandIds.map((id) => (
            <StaleBandPruner key={user.uid + "/" + id} userId={user.uid} bandId={id} />
          ))
        : null}
      {children}
    </BandContext.Provider>
  );
}

/**
 * Drops a `bandIds` entry the user can no longer actually open.
 *
 * Kick / leave: the band still exists, but the get is permission-denied.
 * Delete: leftover member docs still satisfy `isMember`, so the get succeeds
 * with `exists() === false` and no error. Either way the id must leave the
 * profile; only this client can write `users/{uid}`.
 */
function StaleBandPruner({ userId, bandId }: { userId: string; bandId: string }) {
  const { data: band, loading, error } = useDocument(bandDoc(bandId), { requireServer: true });
  useEffect(() => {
    if (loading) return;
    const missing = !band && !error;
    const denied = error?.code === "permission-denied";
    if (!missing && !denied) return;
    void removeBandFromUser(userId, bandId).catch(() => {});
  }, [userId, bandId, band, loading, error]);
  return null;
}

export function useBand() {
  const ctx = useContext(BandContext);
  if (!ctx) throw new Error("useBand must be used inside <BandProvider>");
  return ctx;
}
