"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useBandTasks } from "@/hooks/useTasks";
import { useBand } from "@/providers/BandProvider";
import { useProjects } from "@/hooks/useProjects";
import { taskInsights, taskKey } from "@/lib/taskGraph";
import { TASK_PRIORITY_LABELS, type Task } from "@/types/models";
import { formatTaskDueDate } from "@/lib/taskDates";

export function taskHref(task: Task) {
  return `/tasks?${new URLSearchParams({ band: task.bandId, task: task.id, taskProject: task.projectId ?? "" })}`;
}

export function useTaskContext(bandId: string | null) {
  const { tasks, loading, error } = useBandTasks(bandId);
  const projects = useProjects(bandId);
  const active = useMemo(
    () => tasks.filter((task) => task.projectId === null || projects.byId.has(task.projectId)),
    [tasks, projects.byId],
  );
  const insights = useMemo(() => taskInsights(active), [active]);
  return {
    tasks,
    active,
    insights,
    projects,
    loading: loading || projects.loading,
    error: error ?? projects.error,
  };
}

export function TaskDependencies({
  task,
  context,
}: {
  task: Task;
  context: ReturnType<typeof useTaskContext>;
}) {
  const { members, membersLoading, membersError } = useBand();
  const insight = context.insights.get(taskKey(task.projectId, task.id));
  if (!insight) return null;
  const { blockers, dependents, source, dueDate, dueSource } = insight;
  function taskLink(item: Task) {
    const project =
      item.projectId === null ? "Ohne Projekt" : context.projects.byId.get(item.projectId)?.name;
    const responsible = item.assignedTo.filter((id) => item.responses[id]?.status !== "declined");
    const names = responsible.map(
      (id) =>
        members.find((person) => person.id === id)?.displayName ??
        (membersLoading || membersError ? "Mitglied" : "Ehemaliges Mitglied"),
    );
    return (
      <Link href={taskHref(item)} className="underline underline-offset-2">
        {item.title} (
        {[project, names.join(", ") || "Niemand zugewiesen"].filter(Boolean).join(" · ")})
      </Link>
    );
  }
  return (
    <div className="text-muted space-y-1 text-xs">
      {blockers.length > 0 ? (
        <p>
          Wartet auf{" "}
          {blockers.map((item) => (
            <span
              className="after:content-[',_'] last:after:content-none"
              key={taskKey(item.projectId, item.id)}
            >
              {taskLink(item)}
            </span>
          ))}
        </p>
      ) : null}
      {dependents.length > 0 ? (
        <p>
          Wird benötigt für{" "}
          {dependents.map((item) => (
            <span
              className="after:content-[',_'] last:after:content-none"
              key={taskKey(item.projectId, item.id)}
            >
              {taskLink(item)}
            </span>
          ))}
        </p>
      ) : null}
      {source && insight.priority !== task.priority ? (
        <p>
          Priorität {TASK_PRIORITY_LABELS[insight.priority]} durch {taskLink(source)}
          {source.dueDate && source !== dueSource
            ? ` (fällig am ${formatTaskDueDate(source.dueDate)})`
            : ""}
        </p>
      ) : null}
      {dueSource && dueDate ? (
        <p>
          Früherer Termin durch {taskLink(dueSource)} am {formatTaskDueDate(dueDate)}
        </p>
      ) : null}
    </div>
  );
}
