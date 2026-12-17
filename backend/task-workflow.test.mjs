import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { parseTaskRequest } from "./task-input.mjs";
import { mutateTask } from "./task-workflow.mjs";

test(
  "serializes concurrent dependency edits and closes pending requests once",
  {
    skip: !process.env.FIRESTORE_EMULATOR_HOST,
  },
  async () => {
    const app = initializeApp({ projectId: "demo-veritrack" }, randomUUID());
    const db = getFirestore(app);
    const bandId = `task-workflow-test-${randomUUID()}`;
    const band = db.collection("bands").doc(bandId);
    const mutate = (uid, request) =>
      mutateTask(db, uid, parseTaskRequest({ bandId, projectId: null, ...request }));
    try {
      await Promise.all([
        band.set({ name: "Workflow test" }),
        band.collection("members").doc("host").set({ status: "active", permissionRole: "admin" }),
        band.collection("members").doc("mate").set({ status: "active", permissionRole: "member" }),
        band
          .collection("members")
          .doc("viewer")
          .set({ status: "active", permissionRole: "viewer" }),
      ]);
      await assert.rejects(mutate("viewer", { action: "create", input: { title: "Test" } }), {
        status: 403,
      });
      await assert.rejects(
        mutate("host", { action: "create", input: { title: "Test", assignedTo: ["viewer"] } }),
        { status: 409 },
      );

      const { id: a } = await mutate("host", {
        action: "create",
        input: { title: "A", assignedTo: ["host", "mate"] },
      });
      const { id: b } = await mutate("host", {
        action: "create",
        input: { title: "B", assignedTo: ["mate"] },
      });
      const edge = (from, to) =>
        mutate("host", {
          action: "update",
          taskId: from,
          input: { dependencies: [{ projectId: null, taskId: to }] },
        });
      const edges = await Promise.allSettled([edge(a, b), edge(b, a)]);
      assert.equal(edges.filter((result) => result.status === "fulfilled").length, 1);
      const [blocked, prerequisite] = edges[0].status === "fulfilled" ? [a, b] : [b, a];
      const complete = (taskId, uid = "host") =>
        mutate(uid, { action: "update", taskId, input: { status: "done" } });
      await assert.rejects(complete(blocked), { status: 409 });
      await mutate("host", { action: "update", taskId: blocked, input: { status: "in_progress" } });
      await Promise.all([complete(prerequisite), complete(prerequisite, "mate")]);

      const events = await band
        .collection("_taskEvents")
        .where("type", "==", "task_completed")
        .get();
      assert.equal(events.size, 1);
      const closed = (await band.collection("tasks").doc(prerequisite).get()).data();
      assert.equal(closed.responses.mate.status, "closed");
      await assert.rejects(
        mutate("mate", { action: "respond", taskId: prerequisite, status: "accepted" }),
        { status: 409 },
      );
      await complete(blocked);
      await mutate("host", { action: "update", taskId: prerequisite, input: { status: "todo" } });
      assert.equal((await band.collection("tasks").doc(blocked).get()).data().status, "done");
      await mutate("host", { action: "delete", taskId: prerequisite });
      assert.equal((await band.collection("tasks").doc(prerequisite).get()).exists, false);
      assert.equal((await band.collection("tasks").doc(blocked).get()).data().status, "done");

      const legacy = band.collection("tasks").doc("legacy");
      await legacy.set({
        bandId,
        projectId: null,
        title: "Alt",
        status: "todo",
        assignedTo: ["host", "mate"],
      });
      await mutate("host", {
        action: "update",
        taskId: legacy.id,
        input: { assignedTo: ["host", "mate"] },
      });
      assert.equal((await legacy.get()).data().responses.mate.status, "accepted");
      await mutate("host", {
        action: "update",
        taskId: legacy.id,
        input: { assignedTo: ["host"] },
      });
      await mutate("host", {
        action: "update",
        taskId: legacy.id,
        input: { assignedTo: ["host", "mate"] },
      });
      assert.equal((await legacy.get()).data().responses.mate.status, "pending");

      const respond = (uid, status, reason) =>
        mutate(uid, { action: "respond", taskId: legacy.id, status, reason });
      await band
        .collection("members")
        .doc("other")
        .set({ status: "active", permissionRole: "member" });
      await assert.rejects(respond("other", "accepted"), { status: 403 });
      await respond("mate", "declined", " Schon verplant. ");
      let responses = (await legacy.get()).data().responses;
      assert.deepEqual(responses.mate, { status: "declined", reason: "Schon verplant." });
      assert.deepEqual(responses.host, { status: "accepted", reason: "" });

      await mutate("host", {
        action: "update",
        taskId: legacy.id,
        input: { assignedTo: ["host"] },
      });
      await mutate("host", {
        action: "update",
        taskId: legacy.id,
        input: { assignedTo: ["host", "mate"] },
      });
      await band.collection("members").doc("mate").delete();
      await assert.rejects(respond("mate", "accepted"), { status: 403 });
      responses = (await legacy.get()).data().responses;
      assert.equal(responses.mate.status, "pending");
    } finally {
      await db.recursiveDelete(band);
      await deleteApp(app);
    }
  },
);
