import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc, writeBatch, serverTimestamp } from "firebase/firestore";
import {
  ADMIN,
  BAND_ID,
  ENTRY_OF_MEMBER,
  INVITE_CODE,
  MEMBER,
  PROJECT_ID_1,
  TASK_ID_1,
  VIEWER,
  as,
  createTestEnv,
  seed,
} from "./helpers";

/**
 * Sequence attacks.
 *
 * The rest of the rules suite checks one operation at a time, which is exactly
 * why it missed these: each individual write is legitimate, and only the order
 * grants privileges the user was not meant to have.
 */

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createTestEnv();
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seed(env);
});

const memberRef = (db: ReturnType<typeof as>, uid: string) =>
  doc(db, "bands", BAND_ID, "members", uid);

const rejoinPayload = (permissionRole: string) => ({
  role: "Bass",
  roleColor: "role-2",
  joinedAt: new Date(),
  status: "active",
  permissionRole,
  displayName: "Zurück",
  photoURL: null,
  viaInviteCode: INVITE_CODE,
});

describe("a viewer cannot upgrade themselves by leaving and rejoining", () => {
  it("denies a viewer deleting their own membership", async () => {
    // Leaving is only for plain members. A viewer who could leave would simply
    // rejoin through the invite code as a member, undoing their demotion.
    await assertFails(deleteDoc(memberRef(as(env, VIEWER), VIEWER)));
  });

  it("denies a viewer overwriting their own document with a higher role", async () => {
    await assertFails(setDoc(memberRef(as(env, VIEWER), VIEWER), rejoinPayload("member")));
  });

  it("still lets a viewer read the band, invite code included", async () => {
    // Not a leak to fix: members legitimately see the code. It is the reason
    // rejoining must not be able to grant more than the user already had.
    await assertSucceeds(getDoc(doc(as(env, VIEWER), "bands", BAND_ID)));
  });
});

describe("a plain member may still leave and come back", () => {
  it("allows a member to leave", async () => {
    await assertSucceeds(deleteDoc(memberRef(as(env, MEMBER), MEMBER)));
  });

  it("allows that member to rejoin with a valid code, as a member", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore(), "bands", BAND_ID, "members", MEMBER));
    });
    await assertSucceeds(setDoc(memberRef(as(env, MEMBER), MEMBER), rejoinPayload("member")));
  });

  it("denies that member rejoining as an admin", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore(), "bands", BAND_ID, "members", MEMBER));
    });
    await assertFails(setDoc(memberRef(as(env, MEMBER), MEMBER), rejoinPayload("admin")));
  });
});

describe("the band creator has no permanent back door", () => {
  it("denies an admin deleting their own membership", async () => {
    // Otherwise the band can be left with no admin at all.
    await assertFails(deleteDoc(memberRef(as(env, ADMIN), ADMIN)));
  });

  it("denies the creator re-seeding themselves as admin after being demoted", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), "bands", BAND_ID, "members", ADMIN),
        { permissionRole: "viewer" },
        { merge: true },
      );
    });
    await assertFails(
      setDoc(memberRef(as(env, ADMIN), ADMIN), { permissionRole: "admin" }, { merge: true }),
    );
  });

  it("denies the creator re-seeding themselves after being removed entirely", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore(), "bands", BAND_ID, "members", ADMIN));
    });
    await assertFails(setDoc(memberRef(as(env, ADMIN), ADMIN), rejoinPayload("admin")));
  });
});

describe("an admin cannot change their own permission role", () => {
  it("denies self-demotion, which could leave the band adminless", async () => {
    await assertFails(
      updateDoc(memberRef(as(env, ADMIN), ADMIN), { permissionRole: "viewer" }),
    );
  });

  it("still allows an admin to change somebody else's permission role", async () => {
    await assertSucceeds(
      updateDoc(memberRef(as(env, ADMIN), MEMBER), { permissionRole: "viewer" }),
    );
  });

  it("still allows an admin to edit their own functional role", async () => {
    await assertSucceeds(updateDoc(memberRef(as(env, ADMIN), ADMIN), { role: "Mandoline" }));
  });

  it("denies self-demotion via updateDoc of own permissionRole (leftover)", async () => {
    await assertFails(
      updateDoc(memberRef(as(env, ADMIN), ADMIN), { permissionRole: "member" }),
    );
  });
});

const entryRef = (db: ReturnType<typeof as>, entryId: string) =>
  doc(db, "bands", BAND_ID, "timeEntries", entryId);
const payoutRef = (db: ReturnType<typeof as>, payoutId = "payout-1") =>
  doc(db, "bands", BAND_ID, "payouts", payoutId);

const unpaidOwnEntry = {
  userId: MEMBER,
  projectId: PROJECT_ID_1,
  taskId: null,
  description: "Probe",
  startTime: new Date("2026-08-01T18:00:00Z"),
  endTime: new Date("2026-08-01T20:00:00Z"),
  duration: 120,
  createdAt: new Date(),
};

async function seedPaidOwnEntry() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "bands", BAND_ID, "timeEntries", "paid-own"), {
      ...unpaidOwnEntry,
      payoutId: "payout-1",
    });
  });
}

async function seedPayoutDoc() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "bands", BAND_ID, "payouts", "payout-1"), {
      userId: MEMBER,
      minutes: 120,
      hourlyRateCents: 1250,
      amountCents: 2500,
      createdAt: new Date(),
      createdBy: ADMIN,
    });
  });
}

describe("a member cannot self-serve paid status", () => {
  it("denies a member stamping payoutId on their own unpaid entry", async () => {
    await assertFails(updateDoc(entryRef(as(env, MEMBER), ENTRY_OF_MEMBER), { payoutId: "payout-fake" }));
  });

  it("denies a member creating an entry already marked paid", async () => {
    await assertFails(
      setDoc(entryRef(as(env, MEMBER), "pre-paid"), {
        ...unpaidOwnEntry,
        payoutId: "payout-fake",
      }),
    );
  });

  it("denies a member clearing payoutId on a paid entry", async () => {
    await seedPaidOwnEntry();
    await assertFails(updateDoc(entryRef(as(env, MEMBER), "paid-own"), { payoutId: null }));
  });

  it("denies a member deleting a paid entry", async () => {
    await seedPaidOwnEntry();
    await assertFails(deleteDoc(entryRef(as(env, MEMBER), "paid-own")));
  });

  it("denies a member editing a paid entry", async () => {
    await seedPaidOwnEntry();
    await assertFails(updateDoc(entryRef(as(env, MEMBER), "paid-own"), { description: "x" }));
  });
});

describe("an admin stamp may only set payoutId", () => {
  it("denies stamping payoutId together with another field", async () => {
    await assertFails(
      updateDoc(entryRef(as(env, ADMIN), ENTRY_OF_MEMBER), { payoutId: "p-1", duration: 999 }),
    );
  });
});

describe("payouts are admin-only and immutable", () => {
  it("denies a viewer reading a payout document", async () => {
    await seedPayoutDoc();
    await assertFails(getDoc(payoutRef(as(env, VIEWER))));
  });

  it("denies a member reading a payout document", async () => {
    await seedPayoutDoc();
    await assertFails(getDoc(payoutRef(as(env, MEMBER))));
  });

  it("denies a viewer listing payouts", async () => {
    await seedPayoutDoc();
    await assertFails(getDocs(collection(as(env, VIEWER), "bands", BAND_ID, "payouts")));
  });

  it("denies a member listing payouts", async () => {
    await seedPayoutDoc();
    await assertFails(getDocs(collection(as(env, MEMBER), "bands", BAND_ID, "payouts")));
  });

  it("denies a member creating a payout document", async () => {
    await assertFails(
      setDoc(payoutRef(as(env, MEMBER)), {
        userId: MEMBER,
        minutes: 120,
        hourlyRateCents: 1250,
        amountCents: 2500,
        createdAt: new Date(),
        createdBy: MEMBER,
      }),
    );
  });
});

describe("a session mate cannot keep writing after the copy is closed", () => {
  it("denies a second duration write once endTime is set", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "bands", BAND_ID, "timeEntries", "session-closed"), {
        userId: ADMIN,
        projectId: PROJECT_ID_1,
        taskId: null,
        description: "Gemeinsam",
        startTime: new Date("2026-08-01T18:00:00Z"),
        endTime: new Date("2026-08-01T18:12:00Z"),
        duration: 12,
        createdAt: new Date(),
        payoutId: null,
        sessionId: "sess-1",
        participantIds: [MEMBER, ADMIN],
      });
    });
    await assertFails(
      updateDoc(entryRef(as(env, MEMBER), "session-closed"), { duration: 999 }),
    );
  });

  it("denies creating a backdated completed copy for someone else via a session", async () => {
    const start = new Date("2026-01-01T10:00:00Z");
    const end = new Date("2026-01-01T20:00:00Z");
    await assertFails(
      setDoc(entryRef(as(env, MEMBER), "session-backdate"), {
        userId: ADMIN,
        projectId: PROJECT_ID_1,
        taskId: null,
        description: "Gemeinsam",
        startTime: start,
        endTime: end,
        duration: 600,
        createdAt: new Date(),
        payoutId: null,
        sessionId: "sess-1",
        participantIds: [MEMBER, ADMIN],
      }),
    );
  });
});

describe("shared project management", () => {
  it("validates category colors and rechecks membership after a successful change", async () => {
    const db = as(env, MEMBER);
    const category = doc(db, "bands", BAND_ID, "categories", "studio");
    await assertFails(setDoc(category, { name: "Studio", color: "red" }));
    await assertSucceeds(setDoc(category, { name: "Studio", color: "role-1" }));
    await assertSucceeds(updateDoc(category, { color: "role-8" }));
    await assertFails(updateDoc(category, { color: "role-9" }));
    await assertFails(updateDoc(category, { color: null }));
    await assertSucceeds(updateDoc(memberRef(as(env, ADMIN), MEMBER), { permissionRole: "viewer" }));
    await assertFails(updateDoc(category, { color: "role-2" }));
    expect((await getDoc(category)).data()?.color).toBe("role-8");
  });

  it("checks all co-leads and prevents re-adding a demoted lead", async () => {
    const db = as(env, ADMIN);
    const project = doc(db, "bands", BAND_ID, "projects", PROJECT_ID_1);
    const pair = { ownerId: ADMIN, ownerIds: [ADMIN, MEMBER] };
    await assertFails(updateDoc(project, { ...pair, ownerIds: [ADMIN, ADMIN] }));
    await assertFails(updateDoc(project, { ...pair, ownerIds: [ADMIN, VIEWER] }));
    await assertFails(updateDoc(project, { ...pair, ownerIds: [ADMIN, "unknown"] }));
    await assertSucceeds(updateDoc(project, pair));
    await assertFails(updateDoc(project, { ownerId: MEMBER }));
    await assertSucceeds(updateDoc(memberRef(db, MEMBER), { permissionRole: "viewer" }));
    await assertFails(updateDoc(doc(as(env, MEMBER), "bands", BAND_ID, "projects", PROJECT_ID_1), {
      name: "Changed",
    }));
    await assertSucceeds(updateDoc(project, { name: "Rename with stale lead" }));
    await assertSucceeds(updateDoc(project, { ownerIds: [ADMIN] }));
    await assertFails(updateDoc(project, pair));
    await assertSucceeds(updateDoc(project, { ownerId: null, ownerIds: [] }));
  });

  it("permits seven new leads and a category in one create", async () => {
    const db = as(env, MEMBER);
    const ids = Array.from({ length: 8 }, (_, i) => "lead-" + i);
    await env.withSecurityRulesDisabled(async (ctx) => {
      const setup = ctx.firestore() as unknown as typeof db;
      for (const id of ids) await setDoc(memberRef(setup, id), rejoinPayload("member"));
    });
    await assertSucceeds(setDoc(doc(db, "bands", BAND_ID, "categories", "music"), { name: "Music" }));
    const project = doc(db, "bands", BAND_ID, "projects", "song");
    await assertSucceeds(setDoc(project, {
      name: "Song", description: "", color: "role-1", status: "active",
      createdAt: new Date(), createdBy: MEMBER, ownerId: ids[0], ownerIds: ids.slice(0, 7), categoryId: "music",
    }));
    await assertFails(updateDoc(project, { ownerIds: ids }));
  });

  it("keeps authorship and responsibility separate from permissions after demotion", async () => {
    const db = as(env, MEMBER);
    const category = doc(db, "bands", BAND_ID, "categories", "music");
    const project = doc(db, "bands", BAND_ID, "projects", "song");
    await assertSucceeds(setDoc(category, { name: "Songs" }));
    const data = {
      name: "Demo", description: "", color: "role-1", status: "active",
      createdAt: new Date(), createdBy: MEMBER, ownerId: MEMBER, categoryId: category.id,
    };
    await assertFails(setDoc(project, { ...data, createdBy: ADMIN }));
    await assertSucceeds(setDoc(project, data));
    await assertFails(updateDoc(project, { createdBy: ADMIN }));
    await assertFails(updateDoc(project, { createdAt: new Date(0) }));
    await assertFails(deleteDoc(project));
    await assertSucceeds(updateDoc(memberRef(as(env, ADMIN), MEMBER), { permissionRole: "viewer" }));
    await assertSucceeds(getDoc(category));
    await assertSucceeds(getDoc(project));
    await assertFails(updateDoc(project, { ownerId: null, name: "Changed" }));
    await assertFails(setDoc(doc(db, "bands", BAND_ID, "projects", "other"), { ...data, ownerId: null }));
    await assertFails(updateDoc(category, { name: "Other" }));
    await assertFails(deleteDoc(category));
  });

  it("lets a member categorize an old project and repair a removed assignment", async () => {
    const db = as(env, MEMBER);
    const project = doc(db, "bands", BAND_ID, "projects", PROJECT_ID_1);
    const category = doc(db, "bands", BAND_ID, "categories", "music");
    await assertFails(setDoc(category, { name: "   " }));
    await assertFails(setDoc(category, { name: "Songs", permissionRole: "admin" }));
    await assertFails(updateDoc(project, { categoryId: category.id }));
    await assertFails(updateDoc(project, { ownerId: VIEWER }));
    await assertFails(updateDoc(project, { ownerId: "absent" }));
    await assertSucceeds(setDoc(category, { name: "Songs" }));
    await assertSucceeds(updateDoc(category, { name: "Releases" }));
    await assertSucceeds(updateDoc(project, { categoryId: category.id, ownerId: MEMBER }));
    await assertSucceeds(deleteDoc(category));
    await assertSucceeds(deleteDoc(memberRef(as(env, ADMIN), MEMBER)));
    await assertFails(getDoc(project));
    await assertFails(setDoc(category, { name: "Again" }));
    const adminProject = doc(as(env, ADMIN), "bands", BAND_ID, "projects", PROJECT_ID_1);
    await assertSucceeds(updateDoc(adminProject, { name: "Revised" }));
    expect((await getDoc(adminProject)).data()).toMatchObject({
      ownerId: MEMBER,
      categoryId: category.id,
    });
    await assertSucceeds(updateDoc(adminProject, { ownerId: ADMIN, categoryId: null }));
  });
});

describe("direct task assignments", () => {
  const ref = (uid: string) => doc(as(env, uid), "bands", BAND_ID, "tasks", "personal");
  const task = {
    title: "Aufgabe", description: "", status: "todo", priority: "medium",
    assignedTo: [MEMBER], bandId: BAND_ID, projectId: null,
    dependencies: [], dueDate: null, createdAt: new Date(), createdBy: ADMIN,
  };
  const accepted = { status: "accepted", reason: "" };
  const declined = { status: "declined", reason: "Keine Zeit" };

  it("blocks personal responses even after removal and reassignment", async () => {
    await assertFails(setDoc(ref(ADMIN), { ...task, responses: { [MEMBER]: accepted } }));
    await assertSucceeds(setDoc(ref(ADMIN), { ...task, assignmentNoticeKeys: { [MEMBER]: serverTimestamp() } }));
    await assertFails(updateDoc(ref(MEMBER), { responses: { [MEMBER]: accepted } }));
    await assertFails(updateDoc(ref(ADMIN), { responses: { [MEMBER]: declined } }));
    await assertSucceeds(updateDoc(ref(ADMIN), { assignedTo: [], assignmentNoticeKeys: {} }));
    await assertFails(updateDoc(ref(ADMIN), { assignedTo: [MEMBER], responses: { [MEMBER]: accepted } }));
    await assertSucceeds(updateDoc(ref(ADMIN), { assignedTo: [MEMBER], assignmentNoticeKeys: { [MEMBER]: serverTimestamp() } }));
    await assertFails(updateDoc(ref(MEMBER), { responses: { [MEMBER]: declined } }));
  });

  it("requires server assignment times on creation, additions and recipient changes", async () => {
    const target = ref(ADMIN);
    const forged = new Date("2099-01-01T00:00:00Z");
    await assertFails(setDoc(target, { ...task, assignmentNoticeKeys: { [MEMBER]: forged } }));
    await assertFails(setDoc(target, { ...task, assignmentNoticeKeys: { [MEMBER]: forged.toISOString() } }));
    await assertSucceeds(setDoc(target, { ...task, assignmentNoticeKeys: { [MEMBER]: serverTimestamp() } }));
    const first = (await getDoc(target)).data()!.assignmentNoticeKeys;
    await assertFails(updateDoc(target, {
      assignedTo: [MEMBER, "mate", "other"],
      assignmentNoticeKeys: { ...first, mate: serverTimestamp(), other: forged },
    }));
    await assertSucceeds(updateDoc(target, {
      assignedTo: [MEMBER, "mate", "other"],
      assignmentNoticeKeys: { ...first, mate: serverTimestamp(), other: serverTimestamp() },
    }));
    await assertFails(updateDoc(target, {
      assignedTo: ["next"], assignmentNoticeKeys: { next: first[MEMBER] },
    }));
    await assertSucceeds(updateDoc(target, {
      assignedTo: ["next"], assignmentNoticeKeys: { next: serverTimestamp() },
    }));
    await assertFails(updateDoc(target, { assignmentNoticeKeys: { next: serverTimestamp() } }));
  });

  it("allows assignments to old tasks without manufacturing legacy responses or self-notices", async () => {
    const legacy = doc(as(env, ADMIN), "bands", BAND_ID, "projects", PROJECT_ID_1, "tasks", TASK_ID_1);
    await assertFails(updateDoc(legacy, {
      assignedTo: [MEMBER, ADMIN], responses: {}, legacyAssigneeIds: [MEMBER, ADMIN],
    }));
    await assertFails(updateDoc(legacy, {
      assignedTo: [MEMBER, ADMIN], assignmentNoticeKeys: { [ADMIN]: serverTimestamp() },
    }));
    await assertSucceeds(updateDoc(legacy, { assignedTo: [MEMBER, ADMIN] }));
    await assertFails(updateDoc(legacy, { responses: { [ADMIN]: accepted } }));
  });

  it("keeps historical exclusions until removal and supports explicit reassignment", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "bands", BAND_ID, "tasks", "personal"), {
        ...task, assignedTo: [ADMIN, MEMBER], responses: { [MEMBER]: declined }, closedAssigneeIds: [ADMIN],
      });
    });
    await assertSucceeds(updateDoc(ref(ADMIN), { title: "Aktualisiert" }));
    await assertFails(updateDoc(ref(ADMIN), { responses: {} }));
    await assertFails(updateDoc(ref(MEMBER), { closedAssigneeIds: [] }));
    await assertSucceeds(updateDoc(ref(ADMIN), { assignedTo: [], closedAssigneeIds: [], responses: {} }));
    await assertSucceeds(updateDoc(ref(ADMIN), { assignedTo: [MEMBER], assignmentNoticeKeys: { [MEMBER]: serverTimestamp() } }));
  });

  it("keeps the assignment active across completion and reopening without a reply", async () => {
    await assertSucceeds(setDoc(ref(ADMIN), { ...task, responses: {} }));
    await assertFails(updateDoc(ref(ADMIN), { status: "done", closedAssigneeIds: [MEMBER] }));
    await assertSucceeds(updateDoc(ref(ADMIN), { status: "done" }));
    await assertSucceeds(updateDoc(ref(ADMIN), { status: "todo" }));
    await assertFails(updateDoc(ref(MEMBER), { responses: { [MEMBER]: accepted } }));
  });
});

describe("personal notifications", () => {
  const notice = (db: ReturnType<typeof as>, kind: string, id: string) =>
    doc(db, "bands", BAND_ID, "notifications", `${kind}_${id}`);
  const payload = (kind: string, sourceId: string, userId = MEMBER) => ({
    kind, sourceId, userId, createdAt: serverTimestamp(),
  });
  const sessionEntry = (db: ReturnType<typeof as>, id: string) =>
    doc(db, "bands", BAND_ID, "timeEntries", id);
  const sessionPayload = (userId: string, participantIds: string[]) => ({
    userId, projectId: null, taskId: null, description: "Probe", startTime: serverTimestamp(),
    endTime: null, duration: null, createdAt: serverTimestamp(), payoutId: null,
    sessionId: "session", participantIds, sessionStartedBy: ADMIN, sessionStartedAt: serverTimestamp(),
  });

  it("writes six companion notices atomically within the rules access budget", async () => {
    const companions = [MEMBER, "mate-a", "mate-b", "mate-c", "mate-d", "mate-e"];
    await env.withSecurityRulesDisabled(async (ctx) => {
      await Promise.all(companions.slice(1).map((uid) => setDoc(
        doc(ctx.firestore(), "bands", BAND_ID, "members", uid),
        { status: "active", permissionRole: "member" },
      )));
    });
    const admin = as(env, ADMIN);
    const batch = writeBatch(admin);
    const people = [ADMIN, ...companions];
    batch.set(sessionEntry(admin, "host"), sessionPayload(ADMIN, people));
    for (const uid of companions) {
      batch.set(sessionEntry(admin, uid), sessionPayload(uid, people));
      batch.set(notice(admin, "session_started", uid), payload("session_started", uid, uid));
    }
    await assertSucceeds(batch.commit());
    await assertSucceeds(getDoc(notice(as(env, MEMBER), "session_started", MEMBER)));
    await assertFails(getDoc(notice(admin, "session_started", MEMBER)));
    await assertFails(getDoc(notice(as(env, VIEWER), "session_started", MEMBER)));
    await assertFails(updateDoc(notice(admin, "session_started", MEMBER), { userId: ADMIN }));
    await assertFails(deleteDoc(notice(as(env, MEMBER), "session_started", MEMBER)));
    await assertSucceeds(deleteDoc(memberRef(admin, MEMBER)));
    await assertFails(getDoc(notice(as(env, MEMBER), "session_started", MEMBER)));
  });

  it("rejects retroactive or self-issued session notices and fake recipient references", async () => {
    const admin = as(env, ADMIN);
    const old = new Date(Date.now() - 90_000);
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "bands", BAND_ID, "timeEntries", "old"), {
        ...sessionPayload(MEMBER, [ADMIN, MEMBER]), startTime: old, createdAt: old, sessionStartedAt: old,
      });
    });
    await assertFails(setDoc(notice(admin, "session_started", "old"), payload("session_started", "old")));
    const self = writeBatch(admin);
    self.set(sessionEntry(admin, "self"), sessionPayload(ADMIN, [ADMIN, MEMBER]));
    self.set(notice(admin, "session_started", "self"), payload("session_started", "self", ADMIN));
    await assertFails(self.commit());
    const wrong = writeBatch(admin);
    wrong.set(sessionEntry(admin, "wrong"), sessionPayload(MEMBER, [ADMIN, MEMBER]));
    wrong.set(notice(admin, "session_started", "wrong"), payload("session_started", "wrong", VIEWER));
    await assertFails(wrong.commit());
  });

  it("allows a recent companion notice after commit only once and only from the host", async () => {
    const admin = as(env, ADMIN);
    await assertSucceeds(setDoc(sessionEntry(admin, "recent"), sessionPayload(MEMBER, [ADMIN, MEMBER])));
    await assertFails(setDoc(notice(as(env, MEMBER), "session_started", "recent"), payload("session_started", "recent")));
    await assertSucceeds(setDoc(notice(admin, "session_started", "recent"), payload("session_started", "recent")));
    await assertFails(setDoc(notice(admin, "session_started", "recent"), payload("session_started", "recent")));
    await assertFails(setDoc(notice(admin, "session_started", "alternative"), payload("session_started", "recent")));
  });

  it("only sends payout notices with a same-batch stamp for the same recipient", async () => {
    const admin = as(env, ADMIN);
    const payout = doc(admin, "bands", BAND_ID, "payouts", "payout-new");
    const payoutData = {
      createdBy: ADMIN, createdAt: serverTimestamp(), userId: MEMBER, minutes: 60,
      hourlyRateCents: 2_000, amountCents: 2_000, notificationEntryId: ENTRY_OF_MEMBER,
    };
    const write = (stamp: boolean, addAmount: boolean) => {
      const batch = writeBatch(admin);
      batch.set(payout, payoutData);
      batch.set(notice(admin, "payout_recorded", payout.id), {
        ...payload("payout_recorded", payout.id), ...(addAmount ? { amountCents: 2_000 } : {}),
      });
      if (stamp) batch.update(entryRef(admin, ENTRY_OF_MEMBER), { payoutId: payout.id });
      return batch.commit();
    };
    await assertFails(write(false, false));
    await assertFails(write(true, true));
    await assertSucceeds(write(true, false));
    await assertSucceeds(getDoc(notice(as(env, MEMBER), "payout_recorded", payout.id)));
    await assertFails(getDoc(notice(admin, "payout_recorded", payout.id)));
  });

  it("stores notification state and reads only for their account", async () => {
    const member = as(env, MEMBER);
    const admin = as(env, ADMIN);
    const preferences = (db: ReturnType<typeof as>) => doc(db, "users", MEMBER, "notificationState", "preferences");
    const receipt = (db: ReturnType<typeof as>) => doc(db, "users", MEMBER, "notificationReads", "key");
    await assertSucceeds(setDoc(preferences(member), { leadDays: null }));
    await assertSucceeds(setDoc(preferences(member), { leadDays: 30 }));
    await assertFails(setDoc(preferences(member), { leadDays: 31 }));
    await assertFails(setDoc(preferences(member), { leadDays: 2, extra: true }));
    await assertFails(getDoc(preferences(admin)));
    await assertFails(setDoc(preferences(admin), { leadDays: 5 }));
    await assertSucceeds(setDoc(receipt(member), { readAt: serverTimestamp() }));
    await assertFails(getDoc(receipt(admin)));
    await assertFails(setDoc(receipt(admin), { readAt: serverTimestamp() }));
    await assertFails(setDoc(receipt(member), { readAt: new Date(0) }));
  });

  it("pins assignment notice keys and task completion dates", async () => {
    const admin = as(env, ADMIN);
    const task = doc(admin, "bands", BAND_ID, "projects", PROJECT_ID_1, "tasks", TASK_ID_1);
    await assertFails(updateDoc(task, { assignmentNoticeKeys: { [MEMBER]: "fake" } }));
    await assertSucceeds(updateDoc(task, {
      assignedTo: [MEMBER, "mate"],
      assignmentNoticeKeys: { mate: serverTimestamp() },
    }));
    await assertFails(updateDoc(task, { assignmentNoticeKeys: { mate: "replayed" } }));
    await assertFails(updateDoc(task, { status: "done", completedAt: new Date(0) }));
    await assertSucceeds(updateDoc(task, { status: "done", completedAt: serverTimestamp() }));
    await assertFails(updateDoc(task, { completedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(task, { status: "todo", completedAt: null }));
  });
});

describe("personal push device registration", () => {
  const deviceId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const valid = () => ({
    endpoint: "https://fcm.googleapis.com/fcm/send/example",
    p256dh: "A".repeat(87),
    auth: "B".repeat(22),
    kinds: ["session_started", "task_due"],
    enabled: true,
    createdAt: serverTimestamp(),
  });

  it("keeps an active registration private through channel changes and deletion", async () => {
    const owner = doc(as(env, MEMBER), "users", MEMBER, "pushDevices", deviceId);
    const admin = doc(as(env, ADMIN), "users", MEMBER, "pushDevices", deviceId);
    await assertFails(setDoc(admin, valid()));
    await assertSucceeds(setDoc(owner, valid()));
    await assertSucceeds(getDoc(owner));
    await assertFails(getDoc(admin));
    await assertFails(updateDoc(admin, { enabled: false }));
    await assertSucceeds(updateDoc(owner, { kinds: ["session_started"] }));
    await assertFails(deleteDoc(admin));
    await assertSucceeds(deleteDoc(owner));
    await assertFails(setDoc(admin, valid()));
  });

  it("rejects malformed or expanded registrations and accepts reactivation", async () => {
    const owner = doc(as(env, MEMBER), "users", MEMBER, "pushDevices", deviceId);
    await assertFails(setDoc(owner, { ...valid(), endpoint: "http://example.test/invalid" }));
    await assertFails(setDoc(owner, { ...valid(), kinds: ["session_started", "session_started"] }));
    await assertFails(setDoc(owner, { ...valid(), kind: "private" }));
    await assertSucceeds(setDoc(owner, valid()));
    await assertFails(updateDoc(owner, { auth: "not-a-key" }));
    await assertFails(updateDoc(owner, { kinds: ["unknown"] }));
    await assertSucceeds(setDoc(owner, valid()));
  });
});
