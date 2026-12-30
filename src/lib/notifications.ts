import { isTaskAssignee } from "@/lib/taskAssignments";
import { projectOwnerIds } from "@/lib/projectOwner";
import { formatTaskDueDate, taskDateFromDay, taskDayInBand, taskDueDay } from "@/lib/taskDates";
import { taskKey } from "@/lib/taskGraph";
import type { Project, Task } from "@/types/models";

export type NoticeKind =
  | "task_assigned"
  | "task_released"
  | "task_due"
  | "project_due"
  | "session_started"
  | "payout_recorded";

export type Notice = {
  id: string;
  kind: NoticeKind;
  title: string;
  detail: string;
  href: string | null;
  createdAt: Date | null;
  read: boolean;
};

export type UnreadNotice = Omit<Notice, "read">;

export const DEFAULT_LEAD_DAYS = 7;

export function noticeId(bandId: string, ...segments: string[]) {
  // IDs double as Firestore document IDs. Percent-encoding keeps paths and
  // delimiters inside a single segment.
  return encodeURIComponent(JSON.stringify([bandId, ...segments]));
}

export function notificationTaskHref(task: Task) {
  return `/tasks?${new URLSearchParams({
    band: task.bandId,
    task: task.id,
    taskProject: task.projectId ?? "",
  })}`;
}

export function inDeadlineWindow(day: string, today: string, leadDays: number | null) {
  const end = taskDateFromDay(today);
  if (!end || leadDays === null || day < today) return false;
  end.setUTCDate(end.getUTCDate() + leadDays);
  return day <= taskDueDay(end);
}

export function personalNotices({
  bandId,
  userId,
  projects,
  tasks,
  leadDays,
  today,
}: {
  bandId: string;
  userId: string;
  projects: Project[];
  tasks: Task[];
  leadDays: number | null;
  today: string;
}): UnreadNotice[] {
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  const liveTasks = tasks.filter(
    (task) =>
      task.bandId === bandId && (task.projectId === null || projectsById.has(task.projectId)),
  );
  const byKey = new Map(liveTasks.map((task) => [taskKey(task.projectId, task.id), task]));
  const items: UnreadNotice[] = [];

  for (const task of liveTasks) {
    if (!isTaskAssignee(task, userId)) continue;
    const assignment = task.assignmentNoticeKeys?.[userId];
    const timestamp = assignment ? Date.parse(assignment) : NaN;
    const assignedAt = Number.isFinite(timestamp) ? new Date(timestamp) : null;
    const assignedToday = assignedAt && taskDayInBand(assignedAt) === today;
    const generation = String(task.createdAt.getTime());
    const key = [task.projectId ?? "", task.id, generation];
    const href = notificationTaskHref(task);
    const day = task.dueDate ? taskDueDay(task.dueDate) : null;
    const due = day !== null && inDeadlineWindow(day, today, leadDays);
    const dateText = task.dueDate ? formatTaskDueDate(task.dueDate) : null;
    if (assignment) {
      items.push({
        id: noticeId(bandId, "task_assigned", ...key, assignment ?? "initial"),
        kind: "task_assigned",
        title: "Aufgabe zugewiesen",
        detail:
          assignedToday && due && dateText
            ? `${task.title} · ${day === today ? "Heute fällig" : `Fällig am ${dateText}`}`
            : task.title,
        href,
        createdAt: assignedAt ?? task.createdAt,
      });
    }
    if (task.status === "done") continue;
    if (!assignedToday && due && day && dateText) {
      items.push({
        id: noticeId(bandId, "task_due", ...key, assignment ?? "initial", day),
        kind: "task_due",
        title: day === today ? "Aufgabe heute fällig" : "Aufgabe bald fällig",
        detail: `${task.title} · ${dateText}`,
        href,
        createdAt: null,
      });
    }
    const dependencies = task.dependencies.flatMap((ref) => {
      const match = byKey.get(taskKey(ref.projectId, ref.taskId));
      return match ? [match] : [];
    });
    if (dependencies.length && dependencies.every((dependency) => dependency.status === "done")) {
      const latest = new Date(
        Math.max(...dependencies.map((item) => (item.completedAt ?? item.createdAt).getTime())),
      );
      items.push({
        id: noticeId(
          bandId,
          "task_released",
          ...key,
          assignment ?? "initial",
          latest.toISOString(),
        ),
        kind: "task_released",
        title: "Aufgabe freigegeben",
        detail: task.title,
        href,
        createdAt: latest,
      });
    }
  }

  for (const project of projects) {
    if (!projectOwnerIds(project).includes(userId) || !project.dueDate || project.status === "done")
      continue;
    const day = taskDayInBand(project.dueDate);
    if (!inDeadlineWindow(day, today, leadDays)) continue;
    items.push({
      id: noticeId(bandId, "project_due", project.id, String(project.createdAt.getTime()), day),
      kind: "project_due",
      title: day === today ? "Projekt heute fällig" : "Projekt bald fällig",
      detail: `${project.name} · ${formatTaskDueDate(taskDateFromDay(day)!)}`,
      href: `/projects/${encodeURIComponent(project.id)}`,
      createdAt: null,
    });
  }
  return items;
}
