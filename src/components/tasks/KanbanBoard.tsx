"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { TaskDependencies, useTaskContext } from "./TaskContext";
import { useBandTaskToday } from "@/hooks/useBandTaskToday";
import { comparePersonalTasks, taskKey } from "@/lib/taskGraph";
import { TaskCard } from "./TaskCard";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { moveTask } from "@/lib/data/tasks";
import { startTimer } from "@/lib/data/timeEntries";
import { useAuth } from "@/providers/AuthProvider";
import {
  TASK_STATUS_LABELS,
  TASK_STATUS_ORDER,
  type BandMember,
  type Task,
  type TaskStatus,
} from "@/types/models";
import { cn } from "@/lib/cn";

export function KanbanBoard({
  bandId,
  byStatus,
  personal = false,
  members,
  canEdit,
  canTrack,
  onOpenTask,
  onCreateTask,
}: {
  bandId: string;
  personal?: boolean;
  byStatus: Record<TaskStatus, Task[]>;
  members: BandMember[];
  canEdit: boolean;
  canTrack: boolean;
  onOpenTask: (task: Task) => void;
  onCreateTask: (status: TaskStatus) => void;
}) {
  const context = useTaskContext(bandId);
  const today = useBandTaskToday();
  const { user } = useAuth();
  const { toast, toastError } = useToast();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<TaskStatus | null>(null);
  const ranked = { high: 0, medium: 1, low: 2 };

  async function handleMove(task: Task, status: TaskStatus) {
    if (task.status === status) return;
    if (
      status === "done" &&
      context.insights.get(taskKey(task.projectId, task.id))?.blockers.length
    ) {
      toast("Erledige zuerst die offenen Voraussetzungen.", "error");
      return;
    }
    try {
      await moveTask(bandId, task.projectId, task.id, status);
    } catch (err) {
      toastError(err, "Die Aufgabe konnte nicht verschoben werden.");
    }
  }

  async function handleStartTimer(task: Task) {
    if (!user) return;
    try {
      await startTimer(bandId, user.uid, {
        projectId: task.projectId,
        taskId: task.id,
        description: task.title,
      });
      toast(`Timer läuft: ${task.title}`, "success");
    } catch (err) {
      toastError(err, "Der Timer konnte nicht gestartet werden.");
    }
  }

  return (
    // Horizontal scroll rather than stacking: three columns side by side is the
    // whole point of a board, and stacking them loses the comparison.
    <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
      {TASK_STATUS_ORDER.map((status) => {
        const tasks = [...byStatus[status]].sort((a, b) => {
          if (personal) return comparePersonalTasks(a, b, context.insights);
          const left = context.insights.get(taskKey(a.projectId, a.id));
          const right = context.insights.get(taskKey(b.projectId, b.id));
          return (
            ranked[left?.priority ?? a.priority] - ranked[right?.priority ?? b.priority] ||
            (left?.dueDate?.getTime() ?? Infinity) - (right?.dueDate?.getTime() ?? Infinity)
          );
        });
        const isTarget = dropTarget === status && draggingId !== null;
        return (
          <section
            key={status}
            onDragOver={(e) => {
              if (!canEdit || !draggingId) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setDropTarget(status);
            }}
            onDragLeave={() => setDropTarget((prev) => (prev === status ? null : prev))}
            onDrop={(e) => {
              e.preventDefault();
              setDropTarget(null);
              const taskId = e.dataTransfer.getData("text/plain");
              const task = TASK_STATUS_ORDER.flatMap((s) => byStatus[s]).find(
                (t) => taskKey(t.projectId, t.id) === taskId,
              );
              if (task) void handleMove(task, status);
            }}
            className={cn(
              "flex w-[280px] shrink-0 flex-col gap-2 rounded-lg border p-2.5 transition-colors md:w-auto md:flex-1",
              isTarget ? "border-accent bg-accent-soft" : "border-border bg-surface-2/40",
            )}
          >
            <header className="flex items-center justify-between px-1 py-0.5">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                {TASK_STATUS_LABELS[status]}
                <span className="text-faint text-xs font-normal">{tasks.length}</span>
              </h3>
              {canEdit ? (
                <button
                  type="button"
                  onClick={() => onCreateTask(status)}
                  aria-label={`Aufgabe in "${TASK_STATUS_LABELS[status]}" anlegen`}
                  className="text-faint hover:text-accent rounded-sm p-1 transition-colors"
                >
                  <Plus className="size-4" aria-hidden />
                </button>
              ) : null}
            </header>

            <div className="flex min-h-16 flex-col gap-2">
              {tasks.length === 0 ? (
                <p className="text-faint px-1 py-4 text-center text-xs">
                  {isTarget ? "Hier ablegen" : "Nichts hier"}
                </p>
              ) : (
                tasks.map((task) => (
                  <TaskCard
                    key={taskKey(task.projectId, task.id)}
                    task={task}
                    today={today}
                    members={members}
                    canEdit={canEdit}
                    canTrack={canTrack}
                    dragging={draggingId === taskKey(task.projectId, task.id)}
                    insight={context.insights.get(taskKey(task.projectId, task.id))}
                    dependencies={<TaskDependencies task={task} context={context} />}
                    onOpen={() => onOpenTask(task)}
                    onStartTimer={() => void handleStartTimer(task)}
                    onMove={(next) => void handleMove(task, next)}
                    onDragStart={() => setDraggingId(taskKey(task.projectId, task.id))}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDropTarget(null);
                    }}
                  />
                ))
              )}
            </div>

            {canEdit && tasks.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                className="justify-start"
                onClick={() => onCreateTask(status)}
              >
                <Plus className="size-3.5" aria-hidden />
                Aufgabe
              </Button>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
