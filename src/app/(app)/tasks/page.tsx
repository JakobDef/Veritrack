"use client";

import { isTaskAssignee } from "@/lib/taskAssignments";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { KanbanBoard } from "@/components/tasks/KanbanBoard";
import { TaskDialog } from "@/components/tasks/TaskDialog";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useProjects } from "@/hooks/useProjects";
import { useBandTasks } from "@/hooks/useTasks";
import { useAuth } from "@/providers/AuthProvider";
import { useBand } from "@/providers/BandProvider";
import type { Task, TaskStatus } from "@/types/models";

const ALL = "__all__";
const UNASSIGNED = "__unassigned__";
const DELETED = "__deleted__";

function TasksView() {
  const { activeBandId, members, can } = useBand();
  const { user } = useAuth();
  const { tasks, loading, error } = useBandTasks(activeBandId);
  const {
    projects,
    byId,
    loading: projectsLoading,
    error: projectsError,
  } = useProjects(activeBandId);
  const params = useSearchParams();
  const router = useRouter();
  const projectFilter = params.get("project") ?? ALL;
  const [mine, setMine] = useState(params.get("mine") === "1");
  const [initialStatus, setInitialStatus] = useState<TaskStatus>("todo");
  const selected =
    (params.has("band") && params.get("band") !== activeBandId
      ? null
      : tasks.find(
          (task) =>
            task.id === params.get("task") &&
            (task.projectId ?? "") === (params.get("taskProject") ?? ""),
        )) ?? null;
  const creating = params.get("new") === "1" && can.editTask;
  const byStatus: Record<TaskStatus, Task[]> = { todo: [], in_progress: [], done: [] };
  let hasDeleted = false;

  for (const task of tasks) {
    const deleted = task.projectId !== null && !byId.has(task.projectId);
    hasDeleted ||= deleted;
    if (mine && (!can.editTask || !user || !isTaskAssignee(task, user.uid))) continue;
    const project = deleted ? DELETED : (task.projectId ?? UNASSIGNED);
    if (projectFilter !== ALL ? project !== projectFilter : deleted) continue;
    byStatus[task.status].push(task);
  }

  function changeParams(values: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(values)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    router.replace(next.size ? `/tasks?${next}` : "/tasks", { scroll: false });
  }

  function create(status: TaskStatus) {
    setInitialStatus(status);
    changeParams({ new: "1", task: null, band: null, taskProject: null });
  }

  if (!activeBandId) return null;
  const projectId =
    selected?.projectId ?? (creating && byId.has(projectFilter) ? projectFilter : null);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold">Aufgaben</h1>
        {can.editTask ? (
          <Button onClick={() => create("todo")}>
            <Plus className="size-4" aria-hidden />
            Aufgabe erstellen
          </Button>
        ) : null}
      </header>
      <div className="flex flex-wrap items-end gap-3">
        <Select
          label="Projekt"
          value={projectFilter}
          onChange={(event) => changeParams({ project: event.target.value })}
        >
          <option value={ALL}>Alle Projekte und Aufgaben</option>
          <option value={UNASSIGNED}>Ohne Projekt</option>
          {projects.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
          {hasDeleted ? <option value={DELETED}>Gelöschte Projekte</option> : null}
        </Select>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={mine}
            onChange={(event) => setMine(event.target.checked)}
          />
          Meine Aufgaben
        </label>
      </div>
      {error || projectsError ? (
        <p role="alert" className="text-danger text-sm">
          Die Aufgaben konnten nicht geladen werden.
        </p>
      ) : loading || projectsLoading ? (
        <Skeleton className="h-52" />
      ) : (
        <KanbanBoard
          bandId={activeBandId}
          byStatus={byStatus}
          personal={mine}
          members={members}
          canEdit={can.editTask && projectFilter !== DELETED}
          canTrack={can.trackTime && projectFilter !== DELETED}
          onOpenTask={(task) =>
            changeParams({
              attachments: null,
              band: task.bandId,
              task: task.id,
              taskProject: task.projectId ?? "",
              new: null,
            })
          }
          onCreateTask={create}
        />
      )}
      {params.has("task") && !selected && !loading && !error ? (
        <p role="status" className="text-muted text-sm">
          Diese Aufgabe ist in der aktuellen Band nicht verfügbar.
        </p>
      ) : null}
      <TaskDialog
        open={creating || selected !== null}
        onClose={() =>
          changeParams({ band: null, task: null, taskProject: null, new: null, attachments: null })
        }
        onCreatedForAttachment={(taskId, projectId) =>
          changeParams({
            band: activeBandId,
            task: taskId,
            taskProject: projectId ?? "",
            new: null,
            attachments: "1",
          })
        }
        focusAttachments={params.get("attachments") === "1"}
        bandId={activeBandId}
        projectId={projectId}
        task={selected}
        initialStatus={initialStatus}
        members={members}
        canEdit={can.editTask && (!selected?.projectId || byId.has(selected.projectId))}
        projects={creating ? projects : undefined}
      />
    </div>
  );
}

export default function TasksPage() {
  const { activeBandId } = useBand();
  return (
    <Suspense fallback={<Skeleton className="h-52" />}>
      <TasksView key={activeBandId} />
    </Suspense>
  );
}
