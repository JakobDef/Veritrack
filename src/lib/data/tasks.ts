"use client";

import {
  deleteDoc,
  doc,
  runTransaction,
  serverTimestamp,
  type Transaction,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import { memberDoc, projectDoc, taskDoc, tasksCol } from "@/lib/firebase/paths";
import { canWrite } from "@/lib/permissions";
import { normalizeMaterialLinks } from "@/lib/taskMaterials";
import { taskKey } from "@/lib/taskGraph";
import type { Task, TaskPriority, TaskReference, TaskResponse, TaskStatus } from "@/types/models";

export type TaskInput = {
  title: string;
  description?: string;
  materialLinks?: string[];
  status?: TaskStatus;
  assignedTo?: string[];
  dueDate?: Date | null;
  priority?: TaskPriority;
  dependencies?: TaskReference[];
};

function currentUserId() {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Bitte melde dich erneut an.");
  return uid;
}

function taskFields(input: Partial<TaskInput>) {
  const fields = { ...input };
  if (fields.title !== undefined) {
    fields.title = fields.title.trim();
    if (!fields.title) throw new Error("Gib der Aufgabe einen Titel.");
  }
  if (fields.description !== undefined) fields.description = fields.description.trim();
  if (fields.materialLinks !== undefined)
    fields.materialLinks = normalizeMaterialLinks(fields.materialLinks);
  if (fields.assignedTo) fields.assignedTo = [...new Set(fields.assignedTo)];
  if (fields.dependencies) {
    fields.dependencies = [
      ...new Map(
        fields.dependencies.map((ref) => [taskKey(ref.projectId, ref.taskId), ref]),
      ).values(),
    ];
  }
  return fields;
}

type StoredAssignments = {
  responses?: Record<string, TaskResponse>;
  legacyAssigneeIds?: string[];
  closedAssigneeIds?: string[];
  assignmentNoticeKeys?: Record<string, unknown>;
};

function assignments(
  uid: string,
  current: Task | null,
  stored: StoredAssignments,
  assignedTo: string[],
  status: TaskStatus,
) {
  const retained = (id: string) => assignedTo.includes(id) && current?.assignedTo.includes(id);
  // A server timestamp is both the stable assignment ID and the delivery window's
  // start. Preserve the raw Firestore values (including old UUIDs) during edits.
  const noticeKeys = new Map<string, unknown>(
    Object.entries(stored.assignmentNoticeKeys ?? {}).filter(([id]) => retained(id)),
  );
  for (const id of assignedTo) {
    if (!retained(id) && id !== uid && status !== "done") noticeKeys.set(id, serverTimestamp());
  }
  return {
    assignmentNoticeKeys: Object.fromEntries(noticeKeys),
    // Only prune historical metadata when the corresponding assignee is removed.
    ...(stored.responses && {
      responses: Object.fromEntries(
        Object.entries(stored.responses).filter(([id]) => retained(id)),
      ),
    }),
    ...(stored.legacyAssigneeIds && {
      legacyAssigneeIds: stored.legacyAssigneeIds.filter(retained),
    }),
    ...(stored.closedAssigneeIds && {
      closedAssigneeIds: stored.closedAssigneeIds.filter(retained),
    }),
  };
}

async function checkNewAssignees(
  tx: Transaction,
  bandId: string,
  before: string[],
  after: string[],
) {
  const members = await Promise.all(
    after.filter((id) => !before.includes(id)).map((id) => tx.get(memberDoc(bandId, id))),
  );
  if (members.some((snap) => !canWrite(snap.data()))) {
    throw new Error("Mindestens eine Person ist nicht mehr zuweisbar.");
  }
}

async function checkDependencies(
  tx: Transaction,
  bandId: string,
  dependencies: TaskReference[],
  previous: TaskReference[],
  completing: boolean,
) {
  const previousKeys = new Set(previous.map((ref) => taskKey(ref.projectId, ref.taskId)));
  const projects = new Map<string, Promise<boolean>>();
  await Promise.all(
    dependencies.map(async (ref) => {
      if (ref.projectId !== null && !projects.has(ref.projectId)) {
        projects.set(
          ref.projectId,
          tx.get(projectDoc(bandId, ref.projectId)).then((snap) => snap.exists()),
        );
      }
      const available = ref.projectId === null || (await projects.get(ref.projectId));
      const task = available
        ? (await tx.get(taskDoc(bandId, ref.projectId, ref.taskId))).data()
        : null;
      if (!task && !previousKeys.has(taskKey(ref.projectId, ref.taskId))) {
        throw new Error("Mindestens eine Voraussetzung ist nicht mehr verfügbar.");
      }
      if (task && completing && task.status !== "done") {
        throw new Error("Offene Voraussetzungen verhindern den Abschluss.");
      }
    }),
  );
}

export async function createTask(bandId: string, projectId: string | null, input: TaskInput) {
  const uid = currentUserId();
  const task = doc(tasksCol(bandId, projectId)).withConverter(null);
  const normalized = taskFields(input);
  const fields = {
    title: normalized.title ?? "",
    description: normalized.description ?? "",
    materialLinks: normalized.materialLinks ?? [],
    status: normalized.status ?? "todo",
    assignedTo: normalized.assignedTo ?? [],
    dependencies: normalized.dependencies ?? [],
    dueDate: normalized.dueDate ?? null,
    priority: normalized.priority ?? "medium",
  };
  await runTransaction(db, async (tx) => {
    await Promise.all([
      checkNewAssignees(tx, bandId, [], fields.assignedTo),
      checkDependencies(tx, bandId, fields.dependencies, [], fields.status === "done"),
    ]);
    tx.set(task, {
      ...fields,
      ...assignments(uid, null, {}, fields.assignedTo, fields.status),
      bandId,
      projectId,
      createdBy: uid,
      createdAt: serverTimestamp(),
      completedAt: fields.status === "done" ? serverTimestamp() : null,
    });
  });
  return task.id;
}

export async function updateTask(
  bandId: string,
  projectId: string | null,
  taskId: string,
  input: Partial<TaskInput>,
): Promise<void> {
  const uid = currentUserId();
  const ref = taskDoc(bandId, projectId, taskId);
  const fields = taskFields(input);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current = snap.data();
    if (!current) throw new Error("Aufgabe nicht gefunden.");
    const status = fields.status ?? current.status;
    const completing = status === "done" && current.status !== "done";
    const assignedTo = fields.assignedTo ?? current.assignedTo;
    if (fields.assignedTo) await checkNewAssignees(tx, bandId, current.assignedTo, assignedTo);
    if (completing || fields.dependencies) {
      await checkDependencies(
        tx,
        bandId,
        fields.dependencies ?? current.dependencies,
        current.dependencies,
        status === "done",
      );
    }
    const raw = ref.withConverter(null);
    const stored = fields.assignedTo ? ((await tx.get(raw)).data() ?? {}) : null;
    tx.update(raw, {
      ...fields,
      ...(completing
        ? { completedAt: serverTimestamp() }
        : current.status === "done" && status !== "done"
          ? { completedAt: null }
          : {}),
      ...(stored ? assignments(uid, current, stored, assignedTo, status) : {}),
    });
  });
}

export async function moveTask(
  bandId: string,
  projectId: string | null,
  taskId: string,
  status: TaskStatus,
) {
  await updateTask(bandId, projectId, taskId, { status });
}

export async function deleteTask(bandId: string, projectId: string | null, taskId: string) {
  await deleteDoc(taskDoc(bandId, projectId, taskId));
}
