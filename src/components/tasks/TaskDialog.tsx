"use client";

import { MAX_TASK_MATERIAL_LINKS, materialLinks } from "@/lib/taskMaterials";
import { taskAttachmentsEnabled } from "@/lib/data/taskAttachments";
import { TaskAttachments } from "./TaskAttachments";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog, Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  createTask,
  deleteTask,
  respondToTask,
  updateTask,
  type TaskInput,
} from "@/lib/data/tasks";
import { useAuth } from "@/providers/AuthProvider";
import { TaskDependencies, useTaskContext } from "./TaskContext";
import { taskKey } from "@/lib/taskGraph";
import { taskDateFromDay, taskDueDay } from "@/lib/taskDates";
import { roleColorVar } from "@/lib/roleColors";
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type BandMember,
  type Task,
  type Project,
  type TaskReference,
  type TaskPriority,
  type TaskStatus,
} from "@/types/models";
import { cn } from "@/lib/cn";

type Draft = {
  title: string;
  description: string;
  materialLinks: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  assignedTo: string[];
  dependencies: TaskReference[];
};

function draftFrom(task: Task | null, fallbackStatus: TaskStatus): Draft {
  return {
    title: task?.title ?? "",
    description: task?.description ?? "",
    materialLinks: (task?.materialLinks ?? []).join("\n"),
    status: task?.status ?? fallbackStatus,
    priority: task?.priority ?? "medium",
    dueDate: task?.dueDate ? taskDueDay(task.dueDate) : "",
    assignedTo: task?.assignedTo ?? [],
    dependencies: task?.dependencies ?? [],
  };
}

export function TaskDialog({
  open,
  onClose,
  bandId,
  projectId,
  task,
  initialStatus,
  members,
  canEdit,
  projects,
  onCreatedForAttachment,
  focusAttachments,
}: {
  open: boolean;
  onClose: () => void;
  bandId: string;
  projectId: string | null;
  /** Null means "create". */
  task: Task | null;
  initialStatus: TaskStatus;
  members: BandMember[];
  canEdit: boolean;
  projects?: Project[];
  onCreatedForAttachment?: (taskId: string, projectId: string | null) => void;
  focusAttachments?: boolean;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(task, initialStatus));
  const [initialDraft, setInitialDraft] = useState<Draft>(() => draftFrom(task, initialStatus));
  const [draftProjectId, setDraftProjectId] = useState(projectId);
  const [reason, setReason] = useState("");
  const { user } = useAuth();
  const context = useTaskContext(open ? bandId : null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { toast, toastError } = useToast();

  // See ProjectForm: render-phase re-seed so reopening the dialog for a
  // different task never shows the previous task's values.
  const [seededFor, setSeededFor] = useState<string | null>(null);
  const seedKey = open
    ? task
      ? taskKey(task.projectId, task.id)
      : `new:${projectId}:${initialStatus}`
    : null;
  if (seedKey !== seededFor) {
    setSeededFor(seedKey);
    if (seedKey) {
      const next = draftFrom(task, initialStatus);
      setDraft(next);
      setInitialDraft(next);
      setDraftProjectId(projectId);
      setReason("");
    }
  }

  const isEdit = task !== null;

  const response = user && task ? task.responses[user.uid] : undefined;
  const material = task ? materialLinks(task) : [];
  const canRespond = canEdit && task?.status !== "done" && response?.status === "pending";
  const blocksCompletion = draft.dependencies.some((ref) => {
    const dependency = context.active.find(
      (item) => item.id === ref.taskId && item.projectId === ref.projectId,
    );
    return dependency && dependency.status !== "done";
  });

  async function onRespond(status: "accepted" | "declined") {
    if (!task || !canRespond) return;
    setBusy(true);
    try {
      await respondToTask(
        bandId,
        task.projectId,
        task.id,
        status,
        status === "declined" ? reason.trim() : undefined,
      );
      setReason("");
      toast(status === "accepted" ? "Aufgabe angenommen." : "Aufgabe abgelehnt.", "success");
    } catch (error) {
      toastError(error, "Deine Rückmeldung konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  function toggleAssignee(userId: string) {
    setDraft((d) => ({
      ...d,
      assignedTo: d.assignedTo.includes(userId)
        ? d.assignedTo.filter((id) => id !== userId)
        : [...d.assignedTo, userId],
    }));
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (
      !canEdit ||
      !draft.title.trim() ||
      (draft.status === "done" && blocksCompletion && task?.status !== "done")
    )
      return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const addAttachment = submitter?.getAttribute("value") === "add-attachment";
    setBusy(true);
    try {
      const payload = {
        title: draft.title,
        description: draft.description,
        materialLinks: draft.materialLinks
          .split(/\r?\n/)
          .map((link) => link.trim())
          .filter(Boolean),
        status: draft.status,
        priority: draft.priority,
        assignedTo: draft.assignedTo,
        dependencies: draft.dependencies,
        dueDate: draft.dueDate ? taskDateFromDay(draft.dueDate) : null,
      };
      if (isEdit) {
        const changes: Partial<TaskInput> = {};
        if (draft.title !== initialDraft.title) changes.title = payload.title;
        if (draft.description !== initialDraft.description)
          changes.description = payload.description;
        if (draft.materialLinks !== initialDraft.materialLinks)
          changes.materialLinks = payload.materialLinks;
        if (draft.status !== initialDraft.status) changes.status = payload.status;
        if (draft.priority !== initialDraft.priority) changes.priority = payload.priority;
        if (draft.dueDate !== initialDraft.dueDate) changes.dueDate = payload.dueDate;
        if (JSON.stringify(draft.assignedTo) !== JSON.stringify(initialDraft.assignedTo))
          changes.assignedTo = payload.assignedTo;
        if (JSON.stringify(draft.dependencies) !== JSON.stringify(initialDraft.dependencies))
          changes.dependencies = payload.dependencies;
        if (Object.keys(changes).length) await updateTask(bandId, projectId, task.id, changes);
      } else {
        const id = await createTask(bandId, draftProjectId, payload);
        if (addAttachment && onCreatedForAttachment) {
          onCreatedForAttachment(id, draftProjectId);
          return;
        }
      }
      onClose();
    } catch (err) {
      toastError(err, "Die Aufgabe konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    if (!task) return;
    setBusy(true);
    try {
      await deleteTask(bandId, projectId, task.id);
      toast("Aufgabe gelöscht.", "info");
      setConfirmOpen(false);
      onClose();
    } catch (err) {
      toastError(err, "Die Aufgabe konnte nicht gelöscht werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title={isEdit ? "Aufgabe" : "Neue Aufgabe"}
        footer={
          canEdit ? (
            <>
              {isEdit ? (
                <Button
                  variant="ghost"
                  onClick={() => setConfirmOpen(true)}
                  disabled={busy}
                  className="text-danger mr-auto"
                >
                  <Trash2 className="size-4" aria-hidden />
                  Löschen
                </Button>
              ) : null}
              <Button variant="ghost" onClick={onClose} disabled={busy}>
                Abbrechen
              </Button>
              <Button
                variant="primary"
                type="submit"
                form="task-form"
                loading={busy}
                disabled={
                  !draft.title.trim() ||
                  (draft.status === "done" && blocksCompletion && task?.status !== "done")
                }
              >
                {isEdit ? "Speichern" : "Anlegen"}
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={onClose}>
              Schließen
            </Button>
          )
        }
      >
        <form id="task-form" className="flex flex-col gap-4" onSubmit={onSubmit}>
          {projects ? (
            <Select
              label="Projekt"
              value={draftProjectId ?? ""}
              onChange={(event) => setDraftProjectId(event.target.value || null)}
            >
              <option value="">Ohne Projekt</option>
              {projects.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          ) : null}
          {task?.createdBy ? (
            <p className="text-muted text-sm">
              Anfrage von{" "}
              {members.find((member) => member.id === task.createdBy)?.displayName ??
                "einem ehemaligen Mitglied"}
            </p>
          ) : null}
          {canRespond ? (
            <div className="border-border flex flex-wrap items-end gap-2 rounded-md border p-3">
              <Input
                label="Grund bei Ablehnung (optional)"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => void onRespond("declined")}
              >
                Ablehnen
              </Button>
              <Button type="button" disabled={busy} onClick={() => void onRespond("accepted")}>
                Annehmen
              </Button>
            </div>
          ) : null}
          <Input
            label="Titel"
            required
            autoFocus
            disabled={!canEdit}
            value={draft.title}
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            placeholder="Drums einspielen"
          />
          <Textarea
            label="Beschreibung"
            hint="Optional."
            disabled={!canEdit}
            value={draft.description}
            onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
          />

          {canEdit ? (
            <Textarea
              label="Materiallinks"
              hint={`Bis zu ${MAX_TASK_MATERIAL_LINKS} HTTPS- oder HTTP-Links, einer pro Zeile.`}
              value={draft.materialLinks}
              onChange={(event) =>
                setDraft((current) => ({ ...current, materialLinks: event.target.value }))
              }
            />
          ) : null}
          {material.length > 0 ? (
            <Field label="Material">
              <ul className="flex flex-col gap-1">
                {[...new Set(material)].map((url) => (
                  <li key={url} className="text-accent break-all text-sm">
                    <a href={url} target="_blank" rel="noopener noreferrer" className="underline">
                      {url}
                    </a>
                  </li>
                ))}
              </ul>
            </Field>
          ) : null}
          {open &&
          task &&
          (task.projectId === null || context.projects.byId.has(task.projectId)) ? (
            <TaskAttachments
              key={taskKey(task.projectId, task.id)}
              task={task}
              canEdit={canEdit}
              focusOnOpen={focusAttachments}
            />
          ) : null}
          {!task && canEdit && taskAttachmentsEnabled && onCreatedForAttachment ? (
            <Button
              type="submit"
              value="add-attachment"
              variant="secondary"
              className="self-start"
              disabled={
                busy || !draft.title.trim() || (draft.status === "done" && blocksCompletion)
              }
            >
              Anlegen und Datei hinzufügen
            </Button>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <Select
              label="Status"
              disabled={!canEdit}
              value={draft.status}
              onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value as TaskStatus }))}
            >
              {(Object.entries(TASK_STATUS_LABELS) as [TaskStatus, string][]).map(([v, l]) => (
                <option
                  key={v}
                  value={v}
                  disabled={v === "done" && blocksCompletion && task?.status !== "done"}
                >
                  {l}
                </option>
              ))}
            </Select>
            <Select
              label="Priorität"
              disabled={!canEdit}
              value={draft.priority}
              onChange={(e) =>
                setDraft((d) => ({ ...d, priority: e.target.value as TaskPriority }))
              }
            >
              {(Object.entries(TASK_PRIORITY_LABELS) as [TaskPriority, string][]).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
            <Input
              label="Fällig am"
              type="date"
              disabled={!canEdit}
              value={draft.dueDate}
              onChange={(e) => setDraft((d) => ({ ...d, dueDate: e.target.value }))}
            />
          </div>

          <Field label="Zugewiesen an" hint="Mehrfachauswahl möglich.">
            <div className="flex flex-wrap gap-1.5">
              {members.map((member) => {
                const selected = draft.assignedTo.includes(member.id);
                return (
                  <button
                    key={member.id}
                    type="button"
                    disabled={
                      !canEdit ||
                      (!selected &&
                        (member.status !== "active" || member.permissionRole === "viewer"))
                    }
                    onClick={() => toggleAssignee(member.id)}
                    aria-pressed={selected}
                    className={cn(
                      "flex items-center gap-1.5 rounded-full border py-1 pr-2.5 pl-1 text-xs transition-colors disabled:opacity-60",
                      selected
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-border text-muted hover:border-border-strong hover:text-text",
                    )}
                  >
                    <Avatar
                      name={member.displayName}
                      src={member.photoURL}
                      color={roleColorVar(member.roleColor)}
                      size="xs"
                    />
                    {member.displayName}
                    {task?.assignedTo.includes(member.id) ? (
                      <span>
                        (
                        {
                          {
                            pending: "Antwort offen",
                            closed: "Anfrage beendet",
                            declined: "Abgelehnt",
                            accepted: "Angenommen",
                          }[task.responses[member.id]?.status ?? "accepted"]
                        }
                        )
                      </span>
                    ) : null}
                  </button>
                );
              })}
              {draft.assignedTo
                .filter((id) => !members.some((member) => member.id === id))
                .map((id) => (
                  <button
                    key={id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => toggleAssignee(id)}
                    aria-pressed
                    className="border-border text-muted rounded-full border px-2.5 py-1 text-xs"
                  >
                    Ehemaliges Mitglied entfernen
                  </button>
                ))}
            </div>
          </Field>
          {task?.assignedTo.map((id) => {
            const response = task.responses[id];
            return response?.status === "declined" && response.reason ? (
              <p key={id} className="text-muted text-sm">
                {members.find((member) => member.id === id)?.displayName ?? "Ehemaliges Mitglied"}{" "}
                hat abgelehnt. {response.reason}
              </p>
            ) : null;
          })}
          {task ? <TaskDependencies task={task} context={context} /> : null}
          {canEdit ? (
            <>
              <Select
                label="Voraussetzung hinzufügen"
                value=""
                disabled={context.loading || !!context.error}
                onChange={(event) => {
                  const value = event.target.value;
                  const dependency = context.active.find(
                    (item) => taskKey(item.projectId, item.id) === value,
                  );
                  if (!dependency) return;
                  setDraft((current) => ({
                    ...current,
                    dependencies: [
                      ...current.dependencies,
                      { projectId: dependency.projectId, taskId: dependency.id },
                    ],
                  }));
                }}
              >
                <option value="">Aufgabe auswählen</option>
                {context.active
                  .filter(
                    (item) =>
                      (!task ||
                        taskKey(item.projectId, item.id) !== taskKey(task.projectId, task.id)) &&
                      !draft.dependencies.some(
                        (ref) => ref.taskId === item.id && ref.projectId === item.projectId,
                      ),
                  )
                  .map((item) => (
                    <option
                      key={taskKey(item.projectId, item.id)}
                      value={taskKey(item.projectId, item.id)}
                    >
                      {item.title} (
                      {item.projectId === null
                        ? "Ohne Projekt"
                        : context.projects.byId.get(item.projectId)?.name}
                      )
                    </option>
                  ))}
              </Select>
              {draft.dependencies.map((ref) => {
                const dependency = context.tasks.find(
                  (item) => item.id === ref.taskId && item.projectId === ref.projectId,
                );
                return (
                  <div
                    className="flex items-center justify-between gap-2 text-sm"
                    key={taskKey(ref.projectId, ref.taskId)}
                  >
                    <span>{dependency?.title ?? "Nicht verfügbare Aufgabe"}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setDraft((current) => ({
                          ...current,
                          dependencies: current.dependencies.filter((item) => item !== ref),
                        }))
                      }
                    >
                      Entfernen
                    </Button>
                  </div>
                );
              })}
            </>
          ) : null}
        </form>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => void onDelete()}
        loading={busy}
        title="Aufgabe löschen?"
        description="Bereits erfasste Zeit auf dieser Aufgabe bleibt erhalten."
      />
    </>
  );
}
