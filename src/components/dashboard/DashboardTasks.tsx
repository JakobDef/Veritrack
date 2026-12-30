"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ListTodo } from "lucide-react";
import {
  TaskDependencies,
  TaskProjectLink,
  taskHref,
  useTaskContext,
} from "@/components/tasks/TaskContext";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonList } from "@/components/ui/Skeleton";
import { formatDateShort } from "@/lib/dates";
import { formatTaskDueDate, taskDueDay } from "@/lib/taskDates";
import { useBandTaskToday } from "@/hooks/useBandTaskToday";
import { personalDashboard } from "@/lib/personalDashboard";
import { taskKey } from "@/lib/taskGraph";
import { useBand } from "@/providers/BandProvider";

type TaskContext = ReturnType<typeof useTaskContext>;
type DashboardModel = ReturnType<typeof personalDashboard>;
type TaskItem = DashboardModel["due"][number];
type Relation = DashboardModel["waitingOn"][number];

function TaskRow({
  item: { task, insight },
  context,
  today,
}: {
  item: TaskItem;
  context: TaskContext;
  today: string;
}) {
  const blocked = insight.blockers.length > 0;
  const due = insight.dueDate;
  const day = due && taskDueDay(due);

  return (
    <li className="border-border flex flex-col gap-2 border-b py-3 last:border-b-0">
      <div className="relative flex items-start justify-between gap-3">
        <span className="min-w-0 wrap-anywhere">
          <Link
            href={taskHref(task)}
            className="block text-sm font-medium hover:underline after:absolute after:inset-0"
          >
            {task.title}
          </Link>
          <span className="text-muted block text-xs">
            <TaskProjectLink task={task} context={context} showColor />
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
      </div>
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
  const [expanded, setExpanded] = useState(false);
  if (!relations.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-sm font-semibold">
        {heading} <Badge>{relations.length}</Badge>
      </h4>
      <ul className="text-muted flex flex-col gap-3 text-xs">
        {(expanded ? relations : relations.slice(0, 3)).map(({ task, related, people }) => {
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
                (<TaskProjectLink task={task} context={context} />){" "}
                {direction === "on" ? "wartet auf " : "wird benötigt für "}
              </span>
              <Link href={taskHref(related)} className="text-text hover:underline">
                {related.title}
              </Link>
              <span>
                {" "}
                (<TaskProjectLink task={related} context={context} /> ·{" "}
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
      {relations.length > 3 ? (
        <Button
          size="sm"
          variant="ghost"
          className="text-accent"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Weniger anzeigen" : `Mehr anzeigen (+${relations.length - 3})`}
          <span className="sr-only"> · {heading}</span>
        </Button>
      ) : null}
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
}: {
  dashboard: Dashboard;
  title: string;
  items: TaskItem[];
  preview?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const { context, today, error, loading } = dashboard;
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

export function DashboardSidebar({ dashboard }: { dashboard: Dashboard }) {
  const { model, context, loading, error } = dashboard;
  const { waitingForMe, waitingOn, ledProjects, unassigned } = model;
  const [expanded, setExpanded] = useState(false);
  const projects = [...ledProjects].sort(
    (a, b) =>
      (a.project.dueDate?.getTime() ?? Infinity) - (b.project.dueDate?.getTime() ?? Infinity) ||
      b.risks.length - a.risks.length,
  );
  const dependencies = waitingOn.length + waitingForMe.length;
  return (
    <>
      <TaskCard dashboard={dashboard} title="Nicht zugewiesen" items={unassigned} />
      {!loading && !error && projects.length > 0 ? (
        <Card>
          <CardHeader className="flex-row items-center gap-2">
            <CardTitle>Meine Projekte</CardTitle>
            <Badge>{projects.length}</Badge>
          </CardHeader>
          <CardBody className="pt-2 pb-3">
            <ul className="divide-border divide-y">
              {(expanded ? projects : projects.slice(0, 4)).map(({ project, risks, isDue }) => (
                <li key={project.id} className="py-3 wrap-anywhere">
                  <Link
                    href={`/projects/${encodeURIComponent(project.id)}`}
                    className="flex items-start justify-between gap-2 text-sm font-medium hover:underline"
                  >
                    {project.name}
                    {project.dueDate ? (
                      <span
                        className={
                          isDue ? "text-warning shrink-0 text-xs" : "text-muted shrink-0 text-xs"
                        }
                      >
                        {formatDateShort(project.dueDate)}
                      </span>
                    ) : null}
                  </Link>
                  {risks.length ? (
                    <details className="text-muted mt-1 text-xs">
                      <summary className="hover:text-text cursor-pointer">
                        {risks.length === 1
                          ? "1 offene Aufgabe mit Risiko"
                          : `${risks.length} offene Aufgaben mit Risiko`}
                      </summary>
                      <ul className="mt-2 space-y-2">
                        {risks.map(({ task, insight }) => (
                          <li key={taskKey(task.projectId, task.id)}>
                            <Link href={taskHref(task)} className="text-text hover:underline">
                              {task.title}
                            </Link>
                            {insight.blockers.length ? " · Blockiert" : ""}
                            {insight.priority === "high" ? " · Hohe Priorität" : ""}
                            {insight.dueDate ? ` · ${formatTaskDueDate(insight.dueDate)}` : ""}
                            <TaskDependencies task={task} context={context} />
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : (
                    <p className="text-muted mt-1 text-xs">Keine offenen Risiken</p>
                  )}
                </li>
              ))}
            </ul>
            {projects.length > 4 ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-accent w-full"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? "Weniger anzeigen" : `Mehr anzeigen (+${projects.length - 4})`}
              </Button>
            ) : null}
          </CardBody>
        </Card>
      ) : null}
      {!loading && !error && dependencies > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Abhängigkeiten</CardTitle>
          </CardHeader>
          <CardBody className="space-y-4 pt-3">
            <Relations
              heading="Wer wartet auf mich?"
              relations={waitingForMe}
              context={context}
              direction="for"
            />
            <Relations
              heading="Auf wen warte ich?"
              relations={waitingOn}
              context={context}
              direction="on"
            />
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}

export function DashboardTasks({ dashboard }: { dashboard: Dashboard }) {
  const { model, error, loading, canEdit } = dashboard;
  const { due, blocked, upcoming } = model;
  const hasTasks = due.length || upcoming.length || blocked.length;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Meine Aufgaben</h2>
        <div className="flex flex-wrap gap-3 text-xs">
          {canEdit ? (
            <Link className="hover:underline" href="/tasks?new=1">
              Aufgabe erstellen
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
          {upcoming.length ? (
            <TaskCard dashboard={dashboard} title="Anstehend" items={upcoming} />
          ) : null}
          {blocked.length ? (
            <TaskCard dashboard={dashboard} title="Blockiert" items={blocked} preview={0} />
          ) : null}
        </>
      )}
    </section>
  );
}
