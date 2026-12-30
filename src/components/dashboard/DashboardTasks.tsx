"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ListTodo } from "lucide-react";
import { TaskDependencies, taskHref, useTaskContext } from "@/components/tasks/TaskContext";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { SkeletonList } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { respondToTask } from "@/lib/data/tasks";
import { formatDateShort } from "@/lib/dates";
import { formatTaskDueDate, taskDueDay } from "@/lib/taskDates";
import { useBandTaskToday } from "@/hooks/useBandTaskToday";
import { personalDashboard } from "@/lib/personalDashboard";
import { taskKey } from "@/lib/taskGraph";
import { useBand } from "@/providers/BandProvider";
import { type Task } from "@/types/models";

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
  const due = insight.dueDate;
  const day = due && taskDueDay(due);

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
      <Link href={taskHref(task)} className="group flex items-start justify-between gap-3">
        <span className="min-w-0 wrap-anywhere">
          <span className="block text-sm font-medium group-hover:underline">{task.title}</span>
          <span className="text-muted block text-xs">
            {projectName(task, context)}
            {blocked ? " · Blockiert" : task.status === "in_progress" ? " · In Arbeit" : ""}
            {insight.priority === "high" ? (
              <span className="text-warning"> · Hohe Priorität</span>
            ) : null}
          </span>
        </span>
        {due && day ? (
          <span className="flex shrink-0 flex-col items-end gap-0.5">
            {day <= today ? (
              <Badge tone={day < today ? "danger" : "warning"}>
                {day < today ? "Überfällig" : "Heute"}
              </Badge>
            ) : null}
            {day !== today ? (
              <span className="text-muted text-xs">{formatTaskDueDate(due)}</span>
            ) : null}
          </span>
        ) : (
          <span className="text-muted shrink-0 text-xs">Ohne Frist</span>
        )}
      </Link>
      {blocked || insight.dependents.length ? (
        <details className="text-muted wrap-anywhere text-xs">
          <summary className="hover:text-text cursor-pointer">
            {blocked
              ? `Wartet auf ${insight.blockers.length} ${insight.blockers.length === 1 ? "Aufgabe" : "Aufgaben"}`
              : insight.dueSource
                ? "Vererbte Frist"
                : "Abhängigkeiten"}
          </summary>
          <TaskDependencies task={task} context={context} />
        </details>
      ) : null}
      {canEdit && pending ? (
        <div className="flex flex-wrap items-center gap-2">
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

export function useDashboardTasks(bandId: string | null, userId: string | null) {
  const today = useBandTaskToday();
  const { members, membersLoading, membersError, can } = useBand();
  const context = useTaskContext(bandId);
  const { tasks, projects } = context;
  const model = useMemo(
    () => personalDashboard({ tasks, projects: projects.projects, members, userId, today }),
    [tasks, projects.projects, members, userId, today],
  );
  return {
    today,
    context,
    model,
    canEdit: can.editTask,
    loading: context.loading || membersLoading,
    error: membersError
      ? "Die Mitglieder konnten nicht geladen werden."
      : context.error
        ? "Die Aufgaben konnten nicht geladen werden."
        : null,
  };
}

type Dashboard = ReturnType<typeof useDashboardTasks>;

function TaskCard({
  dashboard,
  title,
  items,
  preview = 4,
  pending = false,
}: {
  dashboard: Dashboard;
  title: string;
  items: TaskItem[];
  preview?: number;
  pending?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const { context, today, canEdit, error, loading } = dashboard;
  const overdue = items.filter(
    ({ insight }) => insight.dueDate && taskDueDay(insight.dueDate) < today,
  ).length;
  const dueToday = items.filter(
    ({ insight }) => insight.dueDate && taskDueDay(insight.dueDate) === today,
  ).length;
  const remaining = items.length - preview;
  const visible = expanded ? items : items.slice(0, preview);
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
        <CardTitle>{title}</CardTitle>
        {!loading && !error ? (
          <>
            <Badge>{items.length}</Badge>
            {overdue ? (
              <span className="text-danger text-xs font-medium">{overdue} überfällig</span>
            ) : null}
            {dueToday ? (
              <span className="text-warning text-xs font-medium">{dueToday} heute</span>
            ) : null}
          </>
        ) : null}
      </CardHeader>
      <CardBody className="pt-2 pb-3">
        {error ? (
          <p role="alert" className="text-danger text-sm">
            {error}
          </p>
        ) : loading ? (
          <div role="status" aria-label="Aufgaben werden geladen">
            <SkeletonList rows={3} />
          </div>
        ) : items.length === 0 ? (
          <p className="text-muted pb-2 text-sm">Keine offenen Aufgaben ohne Zuweisung.</p>
        ) : (
          <>
            {visible.length ? (
              <ul>
                {visible.map((item) => (
                  <TaskRow
                    key={taskKey(item.task.projectId, item.task.id)}
                    item={item}
                    context={context}
                    pending={pending}
                    canEdit={canEdit}
                    today={today}
                  />
                ))}
              </ul>
            ) : null}
            {remaining > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                className="w-full text-accent"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded
                  ? "Weniger anzeigen"
                  : preview
                    ? `Mehr anzeigen (+${remaining})`
                    : "Aufgaben anzeigen"}
                <span className="sr-only"> · {title}</span>
                <ChevronDown className={expanded ? "size-4 rotate-180" : "size-4"} aria-hidden />
              </Button>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}

export function UnassignedTasks({ dashboard }: { dashboard: Dashboard }) {
  return (
    <TaskCard dashboard={dashboard} title="Nicht zugewiesen" items={dashboard.model.unassigned} />
  );
}

export function DashboardTasks({ dashboard }: { dashboard: Dashboard }) {
  const { model, context, error, loading, canEdit } = dashboard;
  const { pending, due, blocked, upcoming, waitingOn, waitingForMe, ledProjects } = model;
  const hasTasks = due.length || pending.length || upcoming.length || blocked.length;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Meine Aufgaben</h2>
        <div className="flex flex-wrap gap-3 text-xs">
          {canEdit ? (
            <Link className="hover:underline" href="/tasks?new=1">
              Aufgabe anfragen
            </Link>
          ) : null}
          <Link className="text-muted hover:underline" href="/tasks?mine=1">
            Alle meine Aufgaben
          </Link>
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      ) : loading ? (
        <div role="status" aria-label="Aufgaben werden geladen">
          <SkeletonList rows={3} />
        </div>
      ) : (
        <>
          {!hasTasks ? (
            <Card>
              <EmptyState
                compact
                icon={ListTodo}
                title="Keine offenen Aufgaben"
                description="Dir ist gerade keine offene Aufgabe zugewiesen."
              />
            </Card>
          ) : null}
          {due.length ? (
            <TaskCard dashboard={dashboard} title="Bis in 7 Tagen fällig" items={due} />
          ) : null}
          {pending.length ? (
            <TaskCard
              dashboard={dashboard}
              title="Offene Bestätigungen"
              items={pending}
              preview={2}
              pending
            />
          ) : null}
          {upcoming.length ? (
            <TaskCard dashboard={dashboard} title="Anstehend" items={upcoming} />
          ) : null}
          {blocked.length ? (
            <TaskCard dashboard={dashboard} title="Blockiert" items={blocked} preview={0} />
          ) : null}
          {waitingOn.length || waitingForMe.length || ledProjects.length ? (
            <Card>
              <details className="p-5">
                <summary className="cursor-pointer text-sm font-semibold">
                  Abhängigkeiten und Projekte
                </summary>
                <div className="mt-4 flex flex-col gap-5">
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
                          <Link
                            href={`/projects/${project.id}`}
                            className="font-medium hover:underline"
                          >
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
                                  {insight.dueDate
                                    ? ` · ${formatTaskDueDate(insight.dueDate)}`
                                    : ""}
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
                </div>
              </details>
            </Card>
          ) : null}
        </>
      )}
    </section>
  );
}
