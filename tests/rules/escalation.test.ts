import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore";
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

describe("personal task responses", () => {
  const ref = (uid: string) => doc(as(env, uid), "bands", BAND_ID, "tasks", "personal");
  const task = {
    title: "Aufgabe", description: "", status: "todo", priority: "medium",
    assignedTo: [MEMBER], responses: {}, bandId: BAND_ID, projectId: null,
    dependencies: [], dueDate: null, createdAt: new Date(), createdBy: ADMIN,
  };
  const accepted = { status: "accepted", reason: "" };

  it("prevents forging consent on creation or by removing and re-adding a recipient", async () => {
    await assertFails(setDoc(ref(ADMIN), { ...task, responses: { [MEMBER]: accepted } }));
    await assertSucceeds(setDoc(ref(ADMIN), task));
    await assertFails(updateDoc(ref(ADMIN), { responses: { [MEMBER]: accepted } }));
    await assertSucceeds(updateDoc(ref(MEMBER), { responses: { [MEMBER]: accepted } }));
    await assertFails(updateDoc(ref(ADMIN), { responses: { [MEMBER]: { status: "declined", reason: "fake" } } }));
    await assertSucceeds(updateDoc(ref(ADMIN), { assignedTo: [], responses: {} }));
    await assertFails(updateDoc(ref(ADMIN), { assignedTo: [MEMBER], responses: { [MEMBER]: accepted } }));
    await assertSucceeds(updateDoc(ref(ADMIN), { assignedTo: [MEMBER], responses: {} }));
    await assertSucceeds(updateDoc(ref(MEMBER), { responses: { [MEMBER]: { status: "declined", reason: "Keine Zeit" } } }));
  });

  it("retains old implicit consent only for continuously assigned legacy recipients", async () => {
    const legacy = doc(as(env, ADMIN), "bands", BAND_ID, "projects", PROJECT_ID_1, "tasks", TASK_ID_1);
    await assertFails(updateDoc(legacy, {
      assignedTo: [MEMBER, ADMIN], responses: {}, legacyAssigneeIds: [MEMBER, ADMIN],
    }));
    await assertSucceeds(updateDoc(legacy, {
      assignedTo: [MEMBER, ADMIN], responses: { [ADMIN]: accepted }, legacyAssigneeIds: [MEMBER],
    }));
    await assertSucceeds(updateDoc(legacy, {
      assignedTo: [ADMIN], legacyAssigneeIds: [],
    }));
    await assertFails(updateDoc(legacy, {
      assignedTo: [MEMBER, ADMIN], legacyAssigneeIds: [MEMBER],
    }));
  });

  it("closes a newly assigned recipient on an already completed task", async () => {
    await assertSucceeds(setDoc(ref(ADMIN), { ...task, assignedTo: [], status: "done" }));
    await assertSucceeds(updateDoc(ref(ADMIN), { assignedTo: [MEMBER], closedAssigneeIds: [MEMBER] }));
    await assertSucceeds(updateDoc(ref(ADMIN), { status: "todo" }));
    await assertFails(updateDoc(ref(MEMBER), { responses: { [MEMBER]: accepted } }));
  });

  it("prevents answering a closed assignment after reopening the task", async () => {
    await assertSucceeds(setDoc(ref(ADMIN), task));
    await assertFails(updateDoc(ref(ADMIN), { closedAssigneeIds: [MEMBER] }));
    await assertSucceeds(updateDoc(ref(ADMIN), { status: "done", closedAssigneeIds: [MEMBER] }));
    await assertFails(updateDoc(ref(ADMIN), { status: "todo", closedAssigneeIds: [] }));
    await assertSucceeds(updateDoc(ref(ADMIN), { status: "todo" }));
    await assertFails(updateDoc(ref(MEMBER), { responses: { [MEMBER]: accepted } }));
  });
});
