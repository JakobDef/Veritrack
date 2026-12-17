"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ListTodo } from "lucide-react";
import { TaskDependencies, taskHref, useTaskContext } from "@/components/tasks/TaskContext";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { SkeletonList } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { moveTask, respondToTask } from "@/lib/data/tasks";
import { formatDateShort } from "@/lib/dates";
import { formatTaskDueDate, taskDueDay } from "@/lib/taskDates";
import { useBandTaskToday } from "@/hooks/useBandTaskToday";
import { personalDashboard } from "@/lib/personalDashboard";
import { taskKey } from "@/lib/taskGraph";
import { useBand } from "@/providers/BandProvider";
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, type Task } from "@/types/models";

type TaskContext = ReturnType<typeof useTaskContext>;
type DashboardModel = ReturnType<typeof personalDashboard>;
type TaskItem = DashboardModel["due"][number];
type Relation = DashboardModel["waitingOn"][number];

function projectName(task: Task, context: TaskContext) {
  return task.projectId
    ? (context.projects.byId.get(task.projectId)?.name ?? "Projekt")
    : "Ohne Projekt";
}

function TaskRow({
  item: { task, insight },
  context,
  pending,
  canEdit,
  today,
}: {
  item: TaskItem;
  context: TaskContext;
  pending: boolean;
  canEdit: boolean;
  today: string;
}) {
  const { toastError } = useToast();
  const [busy, setBusy] = useState(false);
  const [showDecline, setShowDecline] = useState(false);
  const [reason, setReason] = useState("");
  const blocked = insight.blockers.length > 0;
  const due = insight.dueDate ?? task.dueDate;

  async function mutate(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      setShowDecline(false);
      setReason("");
    } catch (error) {
      toastError(error, "Die Aufgabe konnte nicht geändert werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="border-border flex flex-col gap-2 border-b py-3 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link className="wrap-anywhere text-sm font-medium hover:underline" href={taskHref(task)}>
            {task.title}
          </Link>
          <p className="text-muted wrap-anywhere text-xs">{projectName(task, context)}</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Badge tone={blocked ? "warning" : "neutral"}>
            {blocked ? "Blockiert" : TASK_STATUS_LABELS[task.status]}
          </Badge>
          {insight.priority === "high" ? (
            <Badge tone="danger">{TASK_PRIORITY_LABELS.high}</Badge>
          ) : null}
          {due ? (
            <Badge tone={taskDueDay(due) < today ? "warning" : "neutral"}>
              {formatTaskDueDate(due)}
            </Badge>
          ) : null}
        </div>
      </div>
      <TaskDependencies task={task} context={context} />
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          {pending ? (
            <>
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void mutate(() => respondToTask(task.bandId, task.projectId, task.id, "accepted"))
                }
              >
                Annehmen
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                aria-expanded={showDecline}
                onClick={() => setShowDecline(!showDecline)}
              >
                Ablehnen
              </Button>
            </>
          ) : null}
          {task.status === "todo" ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void mutate(() => moveTask(task.bandId, task.projectId, task.id, "in_progress"))
              }
            >
              In Arbeit setzen
            </Button>
          ) : null}
          {!blocked ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void mutate(() => moveTask(task.bandId, task.projectId, task.id, "done"))
              }
            >
              Fertig melden
            </Button>
          ) : null}
        </div>
      ) : null}
      {canEdit && pending && showDecline ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void mutate(() =>
              respondToTask(task.bandId, task.projectId, task.id, "declined", reason),
            );
          }}
        >
          <div className="min-w-36 flex-1">
            <Input
              label="Grund (optional)"
              maxLength={1000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <Button size="sm" variant="secondary" type="submit" disabled={busy}>
            Ablehnung senden
          </Button>
        </form>
      ) : null}
    </li>
  );
}

function Relations({
  heading,
  relations,
  context,
  direction,
}: {
  heading: string;
  relations: Relation[];
  context: TaskContext;
  direction: "on" | "for";
}) {
  if (!relations.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-sm font-semibold">{heading}</h4>
      <ul className="text-muted flex flex-col gap-3 text-xs">
        {relations.map(({ task, related, people }) => {
          const followUp = direction === "on" ? task : related;
          const followUpDue =
            context.insights.get(taskKey(followUp.projectId, followUp.id))?.dueDate ??
            followUp.dueDate;
          return (
            <li
              key={JSON.stringify([
                taskKey(task.projectId, task.id),
                taskKey(related.projectId, related.id),
              ])}
              className="wrap-anywhere"
            >
              <Link href={taskHref(task)} className="text-text hover:underline">
                {task.title}
              </Link>
              <span>
                {" "}
                ({projectName(task, context)}){" "}
                {direction === "on" ? "wartet auf " : "wird benötigt für "}
              </span>
              <Link href={taskHref(related)} className="text-text hover:underline">
                {related.title}
              </Link>
              <span>
                {" "}
                ({projectName(related, context)} ·{" "}
                {people.length
                  ? people.map((person) => person.displayName || "Mitglied").join(", ")
                  : "Niemand zugewiesen"}
                )
              </span>
              {followUpDue ? <span> · Folgefrist {formatTaskDueDate(followUpDue)}</span> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function DashboardTasks({ bandId, userId }: { bandId: string; userId: string }) {
  const today = useBandTaskToday();
  const { members, membersLoading, membersError, can } = useBand();
  const context = useTaskContext(bandId);
  const { tasks, projects } = context;
  const model = useMemo(
    () => personalDashboard({ tasks, projects: projects.projects, members, userId, today }),
    [tasks, projects.projects, members, userId, today],
  );
  const { pending, due, blocked, upcoming, waitingOn, waitingForMe, ledProjects } = model;
  const groups = [
    { key: "pending", title: "Offene Bestätigungen", items: pending },
    {
      key: "due",
      title: "Fällige Aufgaben",
      items: due.filter(({ insight }) => insight.blockers.length === 0),
    },
    {
      key: "blocked",
      title: "Blockierte Aufgaben",
      items: blocked.filter(({ task }) => task.responses[userId]?.status !== "pending"),
    },
    {
      key: "upcoming",
      title: "Anstehend oder ohne Termin",
      items: upcoming.filter(({ insight }) => insight.blockers.length === 0),
    },
  ];
  const hasTasks = groups.some(({ items }) => items.length > 0);

  return (
    <Card className="min-w-0">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Meine Aufgaben</CardTitle>
        <div className="flex flex-wrap gap-3 text-xs">
          {can.editTask ? (
            <Link className="hover:underline" href="/tasks?new=1">
              Aufgabe anfragen
            </Link>
          ) : null}
          <Link className="text-muted hover:underline" href="/tasks?mine=1">
            Alle meine Aufgaben
          </Link>
        </div>
      </CardHeader>
      <CardBody className="flex flex-col gap-5 pt-4">
        {context.error || membersError ? (
          <p role="alert" className="text-danger text-sm">
            {membersError
              ? "Die Mitglieder konnten nicht geladen werden."
              : "Die Aufgaben konnten nicht geladen werden."}
          </p>
        ) : context.loading || membersLoading ? (
          <div role="status" aria-label="Aufgaben werden geladen">
            <SkeletonList rows={3} />
          </div>
        ) : (
          <>
            {hasTasks ? (
              groups
                .filter(({ items }) => items.length > 0)
                .map(({ key, title, items }) => (
                  <section key={key}>
                    <h4 className="text-sm font-semibold">{title}</h4>
                    <ul>
                      {items.map((item) => (
                        <TaskRow
                          key={taskKey(item.task.projectId, item.task.id)}
                          item={item}
                          context={context}
                          pending={key === "pending"}
                          canEdit={can.editTask}
                          today={today}
                        />
                      ))}
                    </ul>
                  </section>
                ))
            ) : (
              <EmptyState
                compact
                icon={ListTodo}
                title="Keine offenen Aufgaben"
                description="Dir ist gerade keine offene Aufgabe zugewiesen."
              />
            )}
            <Relations
              heading="Auf wen warte ich?"
              relations={waitingOn}
              context={context}
              direction="on"
            />
            <Relations
              heading="Wer wartet auf mich?"
              relations={waitingForMe}
              context={context}
              direction="for"
            />
            {ledProjects.length ? (
              <section className="flex flex-col gap-2">
                <h4 className="text-sm font-semibold">Meine Projekte</h4>
                {ledProjects.map(({ project, risks, isDue }) => (
                  <div key={project.id} className="wrap-anywhere text-sm">
                    <Link href={`/projects/${project.id}`} className="font-medium hover:underline">
                      {project.name}
                    </Link>
                    {project.dueDate ? (
                      <p className={isDue ? "text-warning text-xs" : "text-muted text-xs"}>
                        Projektfrist {formatDateShort(project.dueDate)}
                      </p>
                    ) : null}
                    {risks.length ? (
                      <ul className="text-muted mt-1 flex flex-col gap-2 text-xs">
                        {risks.map(({ task, insight }) => (
                          <li key={taskKey(task.projectId, task.id)}>
                            <Link href={taskHref(task)} className="hover:underline">
                              {task.title}
                            </Link>
                            {insight.blockers.length ? " · Blockiert" : ""}
                            {insight.priority === "high" ? " · Hohe Priorität" : ""}
                            {insight.dueDate ? ` · ${formatTaskDueDate(insight.dueDate)}` : ""}
                            <TaskDependencies task={task} context={context} />
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-muted text-xs">Keine offenen Risiken.</p>
                    )}
                  </div>
                ))}
              </section>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
