import type { BandMember, TimeEntry } from "@/types/models";

/**
 * UI permissions mirror Firestore rules, which check band membership
 * independently of these display helpers.
 *
 * `member` is null when the current user is not (yet) part of the band.
 */

type Member = Pick<BandMember, "id" | "permissionRole" | "status"> | null | undefined;

function isActive(member: Member): member is NonNullable<Member> {
  return !!member && member.status === "active";
}

export function isAdmin(member: Member): boolean {
  return isActive(member) && member.permissionRole === "admin";
}

/** Admin or member. Viewers are strictly read-only. */
export function canWrite(member: Member): boolean {
  return isActive(member) && (member.permissionRole === "admin" || member.permissionRole === "member");
}

export function isViewer(member: Member): boolean {
  return isActive(member) && member.permissionRole === "viewer";
}

export function canReadBand(member: Member): boolean {
  return isActive(member);
}

/** Band name, description, photo, invite-code regeneration, deletion. */
export function canManageBand(member: Member): boolean {
  return isAdmin(member);
}

/** Invite, remove, change someone's permission role. */
export function canManageMembers(member: Member): boolean {
  return isAdmin(member);
}

export function canCreateProject(member: Member): boolean {
  return canWrite(member);
}

/** The same active writers manage category names and palette colors. */
export function canEditProject(member: Member): boolean {
  return canWrite(member);
}

// A project write checks the actor, its category and each new lead in Firestore.
export const MAX_PROJECT_OWNERS = 7;

export function canLeadProject(member: Member): boolean {
  return canWrite(member);
}

export function canDeleteProject(member: Member): boolean {
  return isAdmin(member);
}

/** Active writers assign tasks directly. No role can submit a personal response. */
export function canEditTask(member: Member): boolean {
  return canWrite(member);
}

export function canTrackTime(member: Member): boolean {
  return canWrite(member);
}

/** Host creating a live copy for someone else. Both must be writers. */
export function canCreateCompanionEntry(target: Member, actor: Member): boolean {
  return canWrite(actor) && canWrite(target) && !!actor && !!target && actor.id !== target.id;
}

/**
 * A session mate may close or discard another participant's still-running copy.
 * Mirrors `isSessionMateClosing` / `isSessionMateDiscard`.
 */
export function canActOnSessionEntry(
  entry: Pick<TimeEntry, "endTime" | "payoutId" | "sessionId" | "participantIds">,
  member: Member,
): boolean {
  if (entry.payoutId != null) return false;
  if (entry.endTime != null) return false;
  if (!entry.sessionId) return false;
  if (!canWrite(member) || !member) return false;
  return entry.participantIds.includes(member.id);
}

/** Own unpaid entries always; an admin may correct anyone's unpaid entry. Paid is frozen. */
export function canEditTimeEntry(
  entry: Pick<TimeEntry, "userId" | "payoutId">,
  member: Member,
): boolean {
  if (entry.payoutId != null) return false;
  if (!isActive(member)) return false;
  if (isAdmin(member)) return true;
  return canWrite(member) && entry.userId === member.id;
}

/** Payout history and create are admin-only. Mirrors `match /payouts/{payoutId}`. */
export function canReadPayouts(member: Member): boolean {
  return isAdmin(member);
}

export function canCreatePayout(member: Member): boolean {
  return isAdmin(member);
}

/** Members may edit their own functional role and color; admins may edit anyone's. */
export function canEditFunctionalRole(targetUserId: string, member: Member): boolean {
  if (!isActive(member)) return false;
  return isAdmin(member) || member.id === targetUserId;
}

/** Nobody may change their own permission role, not even an admin. */
export function canEditPermissionRole(targetUserId: string, member: Member): boolean {
  return isAdmin(member) && member!.id !== targetUserId;
}

/**
 * Admins remove others. Leaving on your own is limited to plain members: a
 * viewer who could leave would rejoin through the invite code as a member and
 * undo their own demotion, and an admin who could leave could strand the band
 * with nobody able to manage it. Both cases go through an admin instead.
 */
export function canRemoveMember(targetUserId: string, member: Member): boolean {
  if (!isActive(member)) return false;
  if (member.id === targetUserId) return member.permissionRole === "member";
  return isAdmin(member);
}

/** Whether the current user may walk out of the band unaided. */
export function canLeaveBand(member: Member): boolean {
  return isActive(member) && member.permissionRole === "member";
}


/** Push settings live under the signed-in recipient's own user document. */
export function canManagePushDevice(userId: string | null | undefined, ownerId: string) {
  return !!userId && userId === ownerId;
}
