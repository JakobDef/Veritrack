import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeDevice,
  confirmedDevice,
  confirmedSource,
  endpointAllowed,
  pushEvents,
} from "./events.mjs";

const now = new Date("2026-03-29T10:00:00Z");
const before = "2026-03-29T09:57:00Z";
const old = "2026-03-28T15:00:00Z";
const target = { bandId: "band", uid: "recipient", leadDays: 7, projects: [], notices: [], now };
const task = {
  id: "task",
  projectId: null,
  createTime: old,
  updateTime: before,
  assignedTo: ["recipient"],
  assignmentNoticeKeys: { recipient: "assignment" },
  responses: {},
  status: "todo",
};

test("push endpoints restrict hosts and reject unsafe URL components", () => {
  for (const endpoint of [
    "https://fcm.googleapis.com/fcm/send/opaque",
    "https://web.push.apple.com/opaque",
    "https://updates.push.services.mozilla.com/wpush/v2/x",
    "https://wns.notify.windows.com/?token=x",
  ])
    assert.equal(endpointAllowed(endpoint), true);
  for (const endpoint of [
    "https://fcm.googleapis.com.evil.example/fcm/x",
    "http://web.push.apple.com/token",
    "https://fcm.googleapis.com@evil.example/x",
    "https://127.0.0.1/x",
    "https://evil@fcm.googleapis.com/x",
    "https://web.push.apple.com:91/x",
    "https://fcm.googleapis.com/x#fragment",
  ])
    assert.equal(endpointAllowed(endpoint), false);
});

test("device opt-in and age are mandatory per event", () => {
  const key = Buffer.concat([Buffer.from([4]), Buffer.alloc(64)]).toString("base64url");
  const auth = Buffer.alloc(16).toString("base64url");
  const device = {
    id: "8a19ca20-9eee-45b7-843a-a4e59b91ceb4",
    enabled: true,
    kinds: ["task_assigned"],
    endpoint: "https://web.push.apple.com/opaque",
    p256dh: key,
    auth,
    createdAt: old,
  };
  assert.equal(activeDevice(device, "task_assigned", Date.parse(before)), true);
  assert.equal(activeDevice(device, "payout_recorded", Date.parse(before)), false);
  assert.equal(
    activeDevice({ ...device, enabled: false }, "task_assigned", Date.parse(before)),
    false,
  );
  assert.equal(
    activeDevice({ ...device, createdAt: now.toISOString() }, "task_assigned", Date.parse(before)),
    false,
  );
});

test("pending assignments and true releases are scoped and expire", () => {
  const prerequisite = {
    id: "dep",
    projectId: null,
    status: "done",
    completedAt: before,
    assignedTo: [],
  };
  const tasks = [{ ...task, dependencies: [{ projectId: null, taskId: "dep" }] }, prerequisite];
  const events = pushEvents({ ...target, tasks });
  assert.deepEqual(
    events.map(({ kind }) => kind),
    ["task_assigned", "task_released"],
  );
  assert.ok(events.every(({ url }) => url === "/push-open?band=band&task=task&taskProject="));
  assert.deepEqual(pushEvents({ ...target, tasks, uid: "not-assigned" }), []);
  assert.deepEqual(pushEvents({ ...target, tasks, now: new Date("2026-03-29T12:00:00Z") }), []);
  assert.equal(
    pushEvents({ ...target, tasks: [tasks[0], { ...prerequisite, status: "todo" }] }).length,
    1,
  );
});

test("recognizes Vienna lead day across DST and omits the pending duplicate", () => {
  const due = {
    ...task,
    dueDate: "2026-03-29T12:00:00Z",
    responses: { recipient: { status: "accepted" } },
  };
  const events = pushEvents({ ...target, tasks: [due], leadDays: 0 });
  assert.equal(events[0].kind, "task_due");
  assert.equal(new Date(events[0].triggerMs).toISOString(), "2026-03-29T07:00:00.000Z");
  assert.deepEqual(
    pushEvents({ ...target, tasks: [due], leadDays: 0, now: new Date("2026-03-29T06:59:59Z") }),
    [],
  );
  assert.deepEqual(pushEvents({ ...target, tasks: [due], leadDays: null }), []);
  assert.deepEqual(
    pushEvents({ ...target, tasks: [{ ...due, responses: {} }], leadDays: 0 }).map(
      ({ kind }) => kind,
    ),
    ["task_assigned"],
  );
});

test("payout/session payload candidates carry only addressing metadata", () => {
  const events = pushEvents({
    ...target,
    tasks: [],
    notices: [
      { id: "p", kind: "payout_recorded", userId: target.uid, createdAt: before, amountCents: 999 },
      {
        id: "s",
        kind: "session_started",
        userId: target.uid,
        createdAt: before,
        sourceId: "copy",
        description: "private",
      },
      {
        id: "x",
        kind: "session_started",
        userId: "different",
        createdAt: before,
        sourceId: "other",
      },
    ],
  });
  assert.equal(events.length, 2);
  assert.equal(events[0].url, "/push-open?band=band&view=inbox");
  assert.equal(events[1].url, "/push-open?band=band&view=timer");
  assert.equal(events[1].source.id, "copy");
  assert.ok(!JSON.stringify(events).includes("999"));
  assert.ok(!JSON.stringify(events).includes("private"));
});

test("revoked membership and device opt-out after discovery retract delivery", async () => {
  const key = Buffer.concat([Buffer.from([4]), Buffer.alloc(64)]).toString("base64url");
  const original = {
    id: "8a19ca20-9eee-45b7-843a-a4e59b91ceb4",
    enabled: true,
    kinds: ["task_assigned"],
    endpoint: "https://web.push.apple.com/opaque",
    p256dh: key,
    auth: Buffer.alloc(16).toString("base64url"),
    createdAt: old,
  };
  let member = { status: "active", permissionRole: "member" };
  let device = original;
  const db = { get: async (scope) => (scope === "bands" ? member : device) };
  const event = { kind: "task_assigned", triggerMs: Date.parse(before) };
  assert.equal(await confirmedDevice(db, "band", "recipient", original, event), true);
  device = { ...original, enabled: false };
  assert.equal(await confirmedDevice(db, "band", "recipient", original, event), false);
  device = { ...original, endpoint: "https://web.push.apple.com/rotated" };
  assert.equal(await confirmedDevice(db, "band", "recipient", original, event), false);
  device = original;
  member = null;
  assert.equal(await confirmedDevice(db, "band", "recipient", original, event), false);
});

test("source recheck retracts stopped sessions, changed due dates and reminder opt-outs", async () => {
  const events = pushEvents({
    ...target,
    leadDays: 0,
    tasks: [
      {
        ...task,
        dueDate: "2026-03-29T12:00:00Z",
        responses: { recipient: { status: "accepted" } },
      },
    ],
    notices: [
      { id: "n", kind: "session_started", userId: target.uid, sourceId: "copy", createdAt: before },
    ],
  });
  const session = events.find(({ kind }) => kind === "session_started");
  const deadline = events.find(({ kind }) => kind === "task_due");
  let copy = { userId: target.uid, endTime: null, sessionId: "live" };
  let preferences = { leadDays: 0 };
  let current = {
    ...task,
    dueDate: "2026-03-29T12:00:00Z",
    responses: { recipient: { status: "accepted" } },
  };
  const db = { get: async (...path) => ({ copy, preferences, task: current })[path.at(-1)] };
  assert.equal(await confirmedSource(db, target.bandId, target.uid, session, now), true);
  assert.equal(await confirmedSource(db, target.bandId, target.uid, deadline, now), true);
  copy = { ...copy, endTime: before };
  assert.equal(await confirmedSource(db, target.bandId, target.uid, session, now), false);
  preferences = { leadDays: null };
  assert.equal(await confirmedSource(db, target.bandId, target.uid, deadline, now), false);
  preferences = { leadDays: 0 };
  current = { ...current, dueDate: "2026-03-30T12:00:00Z" };
  assert.equal(await confirmedSource(db, target.bandId, target.uid, deadline, now), false);
});
