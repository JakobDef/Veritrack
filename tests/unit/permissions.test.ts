import { describe, expect, it } from "vitest";
import {
  canCreatePayout,
  canCreateProject,
  canDeleteProject,
  canEditFunctionalRole,
  canEditPermissionRole,
  canEditProject,
  canEditTask,
  canEditTimeEntry,
  canLeaveBand,
  canManageBand,
  canManageMembers,
  canReadBand,
  canReadPayouts,
  canRemoveMember,
  canTrackTime,
  canWrite,
  canCreateCompanionEntry,
  canActOnSessionEntry,
  isAdmin,
  isViewer,
} from "@/lib/permissions";
import type { BandMember, PermissionRole } from "@/types/models";

/**
 * Mirrors the matrix asserted in tests/rules/firestore.rules.test.ts. If a case
 * here disagrees with the rules test, one of the two is wrong: fix both.
 */

function member(
  id: string,
  permissionRole: PermissionRole,
  status: BandMember["status"] = "active",
) {
  return { id, permissionRole, status };
}

const admin = member("admin", "admin");
const plain = member("member", "member");
const viewer = member("viewer", "viewer");
const invited = member("invited", "member", "invited");

describe("role predicates", () => {
  it("separates admin from the rest", () => {
    expect(isAdmin(admin)).toBe(true);
    expect(isAdmin(plain)).toBe(false);
    expect(isAdmin(viewer)).toBe(false);
  });

  it("treats admin and member as writers, viewer as read-only", () => {
    expect(canWrite(admin)).toBe(true);
    expect(canWrite(plain)).toBe(true);
    expect(canWrite(viewer)).toBe(false);
    expect(isViewer(viewer)).toBe(true);
  });

  it("denies everything to a non-member", () => {
    for (const subject of [null, undefined]) {
      expect(canReadBand(subject)).toBe(false);
      expect(canWrite(subject)).toBe(false);
      expect(isAdmin(subject)).toBe(false);
      expect(canTrackTime(subject)).toBe(false);
    }
  });

  it("treats a merely invited member as inactive", () => {
    expect(canReadBand(invited)).toBe(false);
    expect(canWrite(invited)).toBe(false);
    expect(canTrackTime(invited)).toBe(false);
  });
});

describe("band management and project deletion are admin-only", () => {
  it.each([
    ["admin", admin, true],
    ["member", plain, false],
    ["viewer", viewer, false],
  ] as const)("%s", (_label, subject, expected) => {
    expect(canManageBand(subject)).toBe(expected);
    expect(canManageMembers(subject)).toBe(expected);
    expect(canDeleteProject(subject)).toBe(expected);
  });
});

describe("project creation and editing", () => {
  it.each([admin, plain, viewer, invited, null])("follows active writer rights for %j", (subject) => {
    const allowed = subject === admin || subject === plain;
    expect(canCreateProject(subject)).toBe(allowed);
    expect(canEditProject(subject)).toBe(allowed);
  });
});

describe("tasks", () => {
  it("lets admins and members edit, viewers not", () => {
    expect(canEditTask(admin)).toBe(true);
    expect(canEditTask(plain)).toBe(true);
    expect(canEditTask(viewer)).toBe(false);
  });
});

describe("time entries", () => {
  const ownEntry = { userId: "member", payoutId: null };
  const foreignEntry = { userId: "someone-else", payoutId: null };
  const ownPaid = { userId: "member", payoutId: "payout-1" };
  const foreignPaid = { userId: "someone-else", payoutId: "payout-1" };

  it("lets a member edit their own unpaid entry only", () => {
    expect(canEditTimeEntry(ownEntry, plain)).toBe(true);
    expect(canEditTimeEntry(foreignEntry, plain)).toBe(false);
  });

  it("lets an admin edit anyone's unpaid entry", () => {
    expect(canEditTimeEntry(ownEntry, admin)).toBe(true);
    expect(canEditTimeEntry(foreignEntry, admin)).toBe(true);
  });

  it("denies a viewer editing even an unpaid entry carrying their own uid", () => {
    expect(canEditTimeEntry({ userId: "viewer", payoutId: null }, viewer)).toBe(false);
  });

  it("freezes paid entries for everyone, including admin", () => {
    expect(canEditTimeEntry(ownPaid, plain)).toBe(false);
    expect(canEditTimeEntry(ownPaid, admin)).toBe(false);
    expect(canEditTimeEntry(foreignPaid, admin)).toBe(false);
  });

  it("lets a writer take another writer along, not a viewer", () => {
    expect(canCreateCompanionEntry(admin, plain)).toBe(true);
    expect(canCreateCompanionEntry(plain, admin)).toBe(true);
    expect(canCreateCompanionEntry(viewer, plain)).toBe(false);
    expect(canCreateCompanionEntry(plain, viewer)).toBe(false);
    expect(canCreateCompanionEntry(plain, plain)).toBe(false);
  });

  it("lets a session mate close a running copy, not a finished one", () => {
    const running = {
      userId: "admin",
      payoutId: null,
      endTime: null,
      sessionId: "sess-1",
      participantIds: ["member", "admin"],
    };
    expect(canActOnSessionEntry(running, plain)).toBe(true);
    expect(canActOnSessionEntry(running, admin)).toBe(true);
    expect(canActOnSessionEntry(running, viewer)).toBe(false);
    expect(canActOnSessionEntry({ ...running, endTime: new Date() }, plain)).toBe(false);
    expect(canActOnSessionEntry({ ...running, sessionId: null }, plain)).toBe(false);
    expect(canActOnSessionEntry({ ...running, participantIds: ["admin"] }, plain)).toBe(false);
  });
});

describe("payouts are admin-only", () => {
  it.each([
    ["admin", admin, true],
    ["member", plain, false],
    ["viewer", viewer, false],
  ] as const)("%s", (_label, subject, expected) => {
    expect(canReadPayouts(subject)).toBe(expected);
    expect(canCreatePayout(subject)).toBe(expected);
  });

  it("keeps rate editing on canManageBand, not a payout helper", () => {
    expect(canManageBand(admin)).toBe(true);
    expect(canManageBand(plain)).toBe(false);
  });
});

describe("the two role concepts stay separate", () => {
  it("lets a member change their own functional role but not their permission role", () => {
    expect(canEditFunctionalRole("member", plain)).toBe(true);
    expect(canEditPermissionRole("member", plain)).toBe(false);
  });

  it("denies a member changing someone else's functional role", () => {
    expect(canEditFunctionalRole("viewer", plain)).toBe(false);
  });

  it("lets an admin change anyone's functional role", () => {
    expect(canEditFunctionalRole("member", admin)).toBe(true);
    expect(canEditFunctionalRole("viewer", admin)).toBe(true);
  });

  it("stops an admin demoting themselves, which would risk an admin-less band", () => {
    expect(canEditPermissionRole("admin", admin)).toBe(false);
    expect(canEditPermissionRole("member", admin)).toBe(true);
  });
});

describe("removing members", () => {
  it("lets an admin remove anyone else", () => {
    expect(canRemoveMember("member", admin)).toBe(true);
    expect(canRemoveMember("viewer", admin)).toBe(true);
  });

  it("lets a plain member leave on their own", () => {
    expect(canRemoveMember("member", plain)).toBe(true);
    expect(canLeaveBand(plain)).toBe(true);
  });

  it("denies a viewer leaving, which would let them rejoin as a member", () => {
    expect(canRemoveMember("viewer", viewer)).toBe(false);
    expect(canLeaveBand(viewer)).toBe(false);
  });

  it("denies an admin leaving, which could strand the band", () => {
    expect(canRemoveMember("admin", admin)).toBe(false);
    expect(canLeaveBand(admin)).toBe(false);
  });

  it("denies removing somebody else without admin", () => {
    expect(canRemoveMember("viewer", plain)).toBe(false);
  });
});
