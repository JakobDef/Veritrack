"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, Clock3, FolderKanban, ListTodo, Play, Timer, Trash2 } from "lucide-react";
import { BandStartupStatus } from "@/components/layout/BandStartupStatus";
import { TimerHero } from "@/components/timer/TimerHero";
import { TeamActivity } from "@/components/timer/TeamActivity";
import { StatNugget } from "@/components/stats/StatNugget";
import { ManualEntryForm } from "@/components/time/ManualEntryForm";
import { EntryOpenTarget } from "@/components/time/TimeEntryList";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonList } from "@/components/ui/Skeleton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/providers/AuthProvider";
import { useBand } from "@/providers/BandProvider";
import { useLastProject } from "@/hooks/useLastProject";
import { useProjects } from "@/hooks/useProjects";
import { useTimeEntries } from "@/hooks/useTimeEntries";
import { TaskDependencies, taskHref, useTaskContext } from "@/components/tasks/TaskContext";
import { taskKey } from "@/lib/taskGraph";
import { endOfDay } from "date-fns";
import { deleteEntry, startTimer } from "@/lib/data/timeEntries";
import { dayRange, formatDateShort, weekRange } from "@/lib/dates";
import { formatDuration, formatTimeOfDay } from "@/lib/time";
import { timeEntryProjectName } from "@/lib/projectLabel";
import { canEditTimeEntry } from "@/lib/permissions";
import { roleColorVar } from "@/lib/roleColors";
import { TASK_PRIORITY_LABELS, type TimeEntry } from "@/types/models";

export default function DashboardPage() {
  const { user } = useAuth();
  const { activeBandId, band, member } = useBand();
  // Initial verification keeps the draft mounted. Once a band's verified
  // identity changes, remount the timer to isolate its draft and pending state.
  const [timerScope, setTimerScope] = useState({ bandId: activeBandId, generation: 0 });
  if (timerScope.bandId !== activeBandId) {
    setTimerScope({
      bandId: activeBandId,
      generation: timerScope.generation + (timerScope.bandId ? 1 : 0),
    });
  }
  const firstName = (member?.displayName || user?.displayName || "").trim().split(/\s+/)[0];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">
          {getGreeting()}
          {firstName ? `, ${firstName}` : ""}
        </h1>
        {band ? <p className="text-muted text-sm">{band.name}</p> : null}
      </header>

      <BandStartupStatus />
      <TimerHero key={timerScope.generation} />

      {activeBandId && user ? <DashboardContent key={`${user.uid}:${activeBandId}`} /> : null}
    </div>
  );
}

function DashboardContent() {
  const { user } = useAuth();
  const { activeBandId, member, can } = useBand();
  const {
    projects,
    byId,
    loading: projectsLoading,
    error: projectsError,
  } = useProjects(activeBandId);
  const { remember } = useLastProject(activeBandId);
  const { toast, toastError } = useToast();
  const [restartingId, setRestartingId] = useState<string | null>(null);
  const [formEntry, setFormEntry] = useState<TimeEntry | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<TimeEntry | null>(null);
  const [busy, setBusy] = useState(false);

  // Captured once on mount: the ranges must stay stable across renders or every
  // render would build a new query. The day rolls over on the next remount,
  // which for a dashboard someone leaves open overnight is acceptable.
  const [mountedAt] = useState(() => new Date());
  const today = useMemo(() => dayRange(mountedAt), [mountedAt]);
  const thisWeek = useMemo(() => weekRange(mountedAt), [mountedAt]);
  const nowMs = mountedAt.getTime();

  const {
    totalMinutes: todayMinutes,
    loading: todayLoading,
    error: todayError,
  } = useTimeEntries({
    bandId: activeBandId,
    userId: user?.uid,
    range: today,
  });
  const {
    totalMinutes: weekMinutes,
    loading: weekLoading,
    error: weekError,
  } = useTimeEntries({
    bandId: activeBandId,
    userId: user?.uid,
    range: thisWeek,
  });
  const {
    entries: recent,
    loading: recentLoading,
    error: recentError,
  } = useTimeEntries({
    bandId: activeBandId,
    userId: user?.uid,
    max: 6,
  });
  const taskContext = useTaskContext(activeBandId);
  const { loading: tasksLoading, error: tasksError } = taskContext;
  const myTasks = taskContext.active.filter((task) =>
    user && task.assignedTo.includes(user.uid) && task.status !== "done" && task.responses[user.uid]?.status !== "declined",
  );
  const urgency = { high: 0, medium: 1, low: 2 };
  myTasks.sort((a, b) => {
    const left = taskContext.insights.get(taskKey(a.projectId, a.id));
    const right = taskContext.insights.get(taskKey(b.projectId, b.id));
    return urgency[left?.priority ?? a.priority] - urgency[right?.priority ?? b.priority] ||
      (left?.dueDate?.getTime() ?? Infinity) - (right?.dueDate?.getTime() ?? Infinity);
  });

  const activeProjects = projects.filter((project) => project.status === "active").length;

  async function restartEntry(entry: TimeEntry) {
    if (!user || !activeBandId || restartingId) return;
    const description = entry.description.trim();
    if (!description) return;
    setRestartingId(entry.id);
    try {
      await startTimer(activeBandId, user.uid, {
        projectId: entry.projectId,
        taskId: entry.taskId,
        description,
      });
      remember(entry.projectId);
    } catch (err) {
      toastError(err, "Der Timer konnte nicht gestartet werden.");
    } finally {
      setRestartingId(null);
    }
  }

  async function onDelete() {
    if (!activeBandId || !pendingDelete) return;
    setBusy(true);
    try {
      await deleteEntry(activeBandId, pendingDelete.id);
      toast("Eintrag gelöscht.", "info");
      setPendingDelete(null);
    } catch (err) {
      toastError(err, "Der Eintrag konnte nicht gelöscht werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatNugget
          label="Heute"
          value={todayLoading || todayError ? "–" : formatDuration(todayMinutes)}
          icon={Clock3}
          hint={
            todayError
              ? "Zeit konnte nicht geladen werden"
              : todayLoading
                ? "Wird geladen"
                : "deine erfasste Zeit"
          }
        />
        <StatNugget
          label="Diese Woche"
          value={weekLoading || weekError ? "–" : formatDuration(weekMinutes)}
          icon={CalendarDays}
          hint={
            weekError
              ? "Zeit konnte nicht geladen werden"
              : weekLoading
                ? "Wird geladen"
                : "Montag bis Sonntag"
          }
        />
        <StatNugget
          label="Aktive Projekte"
          value={projectsLoading || projectsError ? "–" : String(activeProjects)}
          icon={FolderKanban}
          hint={
            projectsError
              ? "Projekte konnten nicht geladen werden"
              : projectsLoading
                ? "Wird geladen"
                : projects.length > activeProjects
                  ? `${projects.length} insgesamt`
                  : undefined
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Meine offenen Aufgaben</CardTitle>
            <div className="flex flex-wrap gap-3 text-xs">
              {can.editTask ? <Link className="hover:underline" href="/tasks?new=1">Aufgabe anfragen</Link> : null}
              <Link className="text-muted hover:underline" href="/tasks?mine=1">Alle meine Aufgaben</Link>
            </div>
          </CardHeader>
          <CardBody className="pt-4">
            {tasksError ? (
              <p role="alert" className="text-danger text-sm">
                Die Aufgaben konnten nicht geladen werden.
              </p>
            ) : tasksLoading ? (
              <SkeletonList rows={3} />
            ) : myTasks.length === 0 ? (
              <EmptyState
                compact
                icon={ListTodo}
                title="Nichts offen"
                description="Dir ist gerade keine Aufgabe zugewiesen."
              />
            ) : (
              <ul className="flex flex-col">
                {myTasks.slice(0, 6).map((task) => {
                  const project = task.projectId === null ? null : byId.get(task.projectId);
                  const insight = taskContext.insights.get(taskKey(task.projectId, task.id));
                  const due = insight?.dueDate ?? task.dueDate;
                  const overdue = due ? endOfDay(due).getTime() < nowMs : false;
                  return (
                    <li key={taskKey(task.projectId, task.id)}>
                      <Link
                        href={taskHref(task)}
                        className="hover:bg-surface-2 -mx-2 flex items-center gap-3 rounded-md px-2 py-2 transition-colors"
                      >
                        <span
                          className="h-8 w-0.5 shrink-0 rounded-full"
                          style={{ backgroundColor: roleColorVar(project?.color) }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{task.title}</span>
                          <span className="text-muted block truncate text-xs">
                            {project?.name ?? "Ohne Projekt"}
                          </span>
                        </span>
                        {user && task.responses[user.uid]?.status === "pending" ? <Badge tone="warning">Antwort offen</Badge> : null}
                        {(insight?.priority ?? task.priority) === "high" ? (
                          <Badge tone="danger">{TASK_PRIORITY_LABELS.high}</Badge>
                        ) : null}
                        {due ? (
                          <Badge tone={overdue ? "warning" : "neutral"}>
                            {formatDateShort(due)}
                          </Badge>
                        ) : null}
                      </Link>
                      <TaskDependencies task={task} context={taskContext} />
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Gerade live</CardTitle>
          </CardHeader>
          <CardBody className="pt-4">
            <TeamActivity />
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Zuletzt erfasst</CardTitle>
          <Link
            href="/time"
            className="text-muted hover:text-accent text-xs underline-offset-4 hover:underline"
          >
            Ganze Historie
          </Link>
        </CardHeader>
        <CardBody className="pt-4">
          {recentError ? (
            <p role="alert" className="text-danger text-sm">
              Die Zeiteinträge konnten nicht geladen werden.
            </p>
          ) : recentLoading ? (
            <SkeletonList rows={3} />
          ) : recent.length === 0 ? (
            <EmptyState
              compact
              icon={Timer}
              title="Noch nichts erfasst"
              description="Starte oben den Timer, und dein erster Eintrag erscheint hier."
            />
          ) : (
            <ul className="flex flex-col">
              {recent.map((entry) => {
                const project = entry.projectId ? byId.get(entry.projectId) : undefined;
                const running = entry.endTime === null;
                const editable = canEditTimeEntry(entry, member);
                const openable = editable && !running;
                return (
                  <li
                    key={entry.id}
                    className="group hover:bg-surface-2 -mx-2 flex items-center gap-3 rounded-md px-2 py-2.5"
                  >
                    <EntryOpenTarget
                      openable={openable}
                      label={`Eintrag bearbeiten: ${timeEntryProjectName(entry.projectId, project)}`}
                      onOpen={() => {
                        setFormEntry(entry);
                        setFormOpen(true);
                      }}
                    >
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: roleColorVar(project?.color) }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">
                          {timeEntryProjectName(entry.projectId, project)}
                          {entry.description ? (
                            <span className="text-muted"> · {entry.description}</span>
                          ) : null}
                        </span>
                        <span className="text-faint block text-xs">
                          {formatDateShort(entry.startTime)} · {formatTimeOfDay(entry.startTime)}
                          {entry.endTime ? ` - ${formatTimeOfDay(entry.endTime)}` : ""}
                        </span>
                      </span>
                      {running ? (
                        <Badge tone="accent">läuft</Badge>
                      ) : (
                        <span className="tabular shrink-0 font-mono text-sm">
                          {formatDuration(entry.duration)}
                        </span>
                      )}
                    </EntryOpenTarget>
                    <span className="flex shrink-0 items-center gap-0.5">
                      {!running && can.trackTime && entry.description.trim() ? (
                        <button
                          type="button"
                          onClick={() => void restartEntry(entry)}
                          disabled={restartingId !== null}
                          aria-label={`Weitertracken: ${entry.description}`}
                          title="Mit denselben Angaben weitertracken"
                          className="text-faint hover:text-accent hover:bg-accent-soft rounded-sm p-1 disabled:opacity-50"
                        >
                          <Play className="size-3.5 fill-current" aria-hidden />
                        </button>
                      ) : null}
                      {editable ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          iconOnly
                          aria-label="Eintrag löschen"
                          className="hover:text-danger md:opacity-0 md:transition-opacity md:group-focus-within:opacity-100 md:group-hover:opacity-100"
                          onClick={() => setPendingDelete(entry)}
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </Button>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>

      {activeBandId && user ? (
        <ManualEntryForm
          open={formOpen}
          onClose={() => setFormOpen(false)}
          bandId={activeBandId}
          userId={user.uid}
          projects={projects}
          entry={formEntry}
          existingEntries={recent}
        />
      ) : null}

      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => void onDelete()}
        loading={busy}
        title="Eintrag löschen?"
        description={
          pendingDelete
            ? `${formatDuration(pendingDelete.duration)} auf "${timeEntryProjectName(pendingDelete.projectId, pendingDelete.projectId ? byId.get(pendingDelete.projectId) : undefined)}" werden entfernt.`
            : ""
        }
      />
    </>
  );
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return "Noch wach";
  if (hour < 11) return "Guten Morgen";
  if (hour < 18) return "Hallo";
  return "Guten Abend";
}
