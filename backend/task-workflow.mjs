import { FieldValue } from "firebase-admin/firestore";
import { assert } from "./task-input.mjs";
import { hasDependencyCycle, isBlocked, taskKey } from "./task-graph.mjs";

function canWrite(member) {
  return member?.status === "active" && ["admin", "member"].includes(member.permissionRole);
}

function activeTaskReference(doc, band, projectIds) {
  const parent = doc.ref.parent.parent;
  if (parent?.path === band.path) return { projectId: null, taskId: doc.id };
  if (parent?.parent.path === `${band.path}/projects` && projectIds.has(parent.id)) {
    return { projectId: parent.id, taskId: doc.id };
  }
  return null;
}

function assignmentResponses(current, assignedTo, actorId) {
  const responses = new Map();
  for (const id of assignedTo) {
    if (current?.assignedTo?.includes(id)) {
      responses.set(id, current.responses?.[id] ?? { status: "accepted", reason: "" });
    } else {
      responses.set(id, { status: id === actorId ? "accepted" : "pending", reason: "" });
    }
  }
  return Object.fromEntries(responses);
}

export async function mutateTask(db, uid, request) {
  const { action, bandId, projectId, taskId, patch } = request;
  const band = db.collection("bands").doc(bandId);
  const projects = band.collection("projects");
  const taskCollection = (projectId === null ? band : projects.doc(projectId)).collection("tasks");
  const ref = action === "create" ? taskCollection.doc() : taskCollection.doc(taskId);
  // All mutations lock the same band document before querying the graph. The
  // lock also serializes insertions that are not covered by document reads.
  const lock = band.collection("_taskWorkflow").doc("lock");
  const events = band.collection("_taskEvents");

  await db.runTransaction(async (tx) => {
    await tx.get(lock);
    const [bandSnap, membership, task] = await Promise.all([
      tx.get(band),
      tx.get(band.collection("members").doc(uid)),
      tx.get(ref),
    ]);
    assert(
      bandSnap.exists && canWrite(membership.data()),
      "Du darfst diese Aufgabe nicht ändern.",
      403,
    );
    const current = task.data();
    assert(action === "create" || current, "Aufgabe nicht gefunden.", 404);

    if (projectId !== null) {
      const project = await tx.get(projects.doc(projectId));
      assert(project.exists, "Projekt nicht gefunden.", 404);
    }
    const finish = () => tx.set(lock, { updatedAt: FieldValue.serverTimestamp() });
    const createEvent = (type, userIds) => {
      tx.create(events.doc(), {
        type,
        userIds,
        bandId,
        projectId,
        taskId: ref.id,
        actorId: uid,
        createdAt: FieldValue.serverTimestamp(),
      });
    };

    if (action === "delete") {
      tx.delete(ref);
      finish();
      return;
    }
    if (action === "respond") {
      assert(current.assignedTo?.includes(uid), "Diese Aufgabe ist dir nicht zugewiesen.", 403);
      assert(current.status !== "done", "Diese Aufgabe ist bereits fertig.", 409);
      const responses = { ...current.responses };
      const previous = Object.hasOwn(responses, uid)
        ? responses[uid]
        : { status: "accepted", reason: "" };
      if (previous.status === request.status && previous.reason === request.reason) return;
      assert(previous.status === "pending", "Du hast die Anfrage bereits beantwortet.", 409);
      responses[uid] = { status: request.status, reason: request.reason };
      tx.update(ref, { responses });
      if (current.createdBy && current.createdBy !== uid)
        createEvent("task_response", [current.createdBy]);
      finish();
      return;
    }

    const next = {
      description: "",
      status: "todo",
      priority: "medium",
      assignedTo: [],
      dependencies: [],
      dueDate: null,
      ...current,
      ...patch,
    };
    const newAssignees = next.assignedTo.filter((id) => !current?.assignedTo?.includes(id));
    const newlyAssigned = await Promise.all(
      newAssignees.map((id) => tx.get(band.collection("members").doc(id))),
    );
    assert(
      newlyAssigned.every((member) => canWrite(member.data())),
      "Mindestens eine Person ist nicht mehr zuweisbar.",
      409,
    );
    const completes = next.status === "done" && current?.status !== "done";
    if (patch.dependencies || completes) {
      const [projectDocs, taskDocs] = await Promise.all([
        tx.get(projects),
        tx.get(db.collectionGroup("tasks").where("bandId", "==", bandId)),
      ]);
      const projectIds = new Set(projectDocs.docs.map((doc) => doc.id));
      const tasks = new Map();
      for (const doc of taskDocs.docs) {
        const reference = activeTaskReference(doc, band, projectIds);
        if (reference) tasks.set(taskKey(reference), doc.data());
      }
      const key = taskKey({ projectId, taskId: ref.id });
      tasks.set(key, next);
      const previousRefs = new Set((current?.dependencies ?? []).map(taskKey));
      assert(
        next.dependencies.every(
          (reference) => previousRefs.has(taskKey(reference)) || tasks.has(taskKey(reference)),
        ),
        "Mindestens eine Voraussetzung ist nicht mehr verfügbar.",
        409,
      );
      assert(
        !hasDependencyCycle(tasks, key),
        "Die gewählten Voraussetzungen bilden einen Kreis.",
        409,
      );
      assert(
        !(completes || (next.status === "done" && patch.dependencies)) || !isBlocked(next, tasks),
        "Offene Voraussetzungen verhindern den Abschluss.",
        409,
      );
    }

    if (completes || patch.assignedTo || action === "create") {
      next.responses = assignmentResponses(current, next.assignedTo, uid);
      if (next.status === "done") {
        next.responses = Object.fromEntries(
          Object.entries(next.responses).map(([id, value]) => [
            id,
            value.status === "pending" ? { status: "closed", reason: "" } : value,
          ]),
        );
      }
    }

    if (action === "create") {
      tx.create(ref, {
        ...next,
        bandId,
        projectId,
        createdBy: uid,
        createdAt: FieldValue.serverTimestamp(),
      });
    } else {
      tx.update(ref, {
        ...patch,
        ...(next.responses && (completes || patch.assignedTo) ? { responses: next.responses } : {}),
      });
    }
    if (completes) createEvent("task_completed", next.assignedTo);
    else if (next.status !== "done") {
      const recipients = newAssignees.filter((id) => id !== uid);
      if (recipients.length) createEvent("task_assigned", recipients);
    }
    finish();
  });
  return { id: ref.id };
}
