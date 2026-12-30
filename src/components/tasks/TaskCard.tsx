"use client";

import { canWrite } from "@/lib/permissions";
import { isTaskAssignee } from "@/lib/taskAssignments";
import { CalendarClock, Play } from "lucide-react";
import { AvatarStack } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { formatTaskDueDate, taskDueDay } from "@/lib/taskDates";
import { roleColorVar } from "@/lib/roleColors";
import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  type BandMember,
  type Task,
  type TaskStatus,
} from "@/types/models";
import { taskKey } from "@/lib/taskGraph";
import type { TaskInsight } from "@/lib/taskGraph";
import { cn } from "@/lib/cn";

const PRIORITY_TONE = { high: "danger", medium: "neutral", low: "neutral" } as const;

export function TaskCard({
  task,
  today,
  members,
  canEdit,
  canTrack,
  dragging,
  insight,
  dependencies,
  onOpen,
  onStartTimer,
  onMove,
  onDragStart,
  onDragEnd,
}: {
  task: Task;
  today: string;
  members: BandMember[];
  canEdit: boolean;
  canTrack: boolean;
  dragging?: boolean;
  insight?: TaskInsight;
  dependencies?: React.ReactNode;
  onOpen: () => void;
  onStartTimer: () => void;
  onMove: (status: TaskStatus) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}) {
  const assignees = task.assignedTo
    .filter((id) => isTaskAssignee(task, id))
    .map((id) => members.find((m) => m.id === id))
    .filter((m): m is BandMember => canWrite(m))
    .map((m) => ({ name: m.displayName, src: m.photoURL, color: roleColorVar(m.roleColor) }));

  const due = insight?.dueDate ?? task.dueDate;
  const overdue = due !== null && task.status !== "done" && taskDueDay(due) < today;
  const blocked = (insight?.blockers.length ?? 0) > 0;
  const key = taskKey(task.projectId, task.id);

  return (
    <article
      draggable={canEdit}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", key);
        onDragStart?.();
      }}
      onDragEnd={onDragEnd}
      className={cn(
        "border-border bg-surface group flex flex-col gap-2 rounded-md border p-3 shadow-sm transition-shadow",
        canEdit && "cursor-grab active:cursor-grabbing",
        dragging && "opacity-40",
        "hover:shadow-md",
      )}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 flex-1 text-left text-sm font-medium hover:underline"
        >
          {task.title}
        </button>
        {canTrack ? (
          <button
            type="button"
            onClick={onStartTimer}
            aria-label={`Timer für "${task.title}" starten`}
            title="Timer für diese Aufgabe starten"
            className="text-faint hover:text-accent hover:bg-accent-soft -m-1 shrink-0 rounded-sm p-2 transition-all md:p-1 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 focus-visible:opacity-100"
          >
            <Play className="size-3.5 fill-current" aria-hidden />
          </button>
        ) : null}
      </div>

      {task.description ? (
        <p className="text-muted line-clamp-2 text-xs">{task.description}</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        {(insight?.priority ?? task.priority) === "high" ? (
          <Badge tone={PRIORITY_TONE.high}>{TASK_PRIORITY_LABELS.high}</Badge>
        ) : null}
        {due ? (
          <Badge tone={overdue ? "warning" : "neutral"}>
            <CalendarClock className="size-3" aria-hidden />
            {formatTaskDueDate(due)}
          </Badge>
        ) : null}
        <span className="flex-1" />
        {assignees.length > 0 ? <AvatarStack people={assignees} size="xs" max={3} /> : null}
      </div>

      {dependencies}

      {/* Keyboard- and touch-accessible alternative to dragging. */}
      {canEdit ? (
        <label className="sr-only" htmlFor={`move-${key}`}>
          Status von {task.title}
        </label>
      ) : null}
      {canEdit ? (
        <select
          id={`move-${key}`}
          value={task.status}
          onChange={(e) => onMove(e.target.value as TaskStatus)}
          className="border-border bg-surface-2 text-muted hover:text-text mt-0.5 w-full rounded-sm border px-1.5 py-1 text-[11px] md:opacity-0 md:transition-opacity md:group-focus-within:opacity-100 md:group-hover:opacity-100"
        >
          {(Object.entries(TASK_STATUS_LABELS) as [TaskStatus, string][]).map(([value, label]) => (
            <option
              key={value}
              value={value}
              disabled={value === "done" && blocked && task.status !== "done"}
            >
              {label}
            </option>
          ))}
        </select>
      ) : null}
    </article>
  );
}
