import { addHours } from "date-fns";
import { taskDateFromDay, taskDayInBand, taskDueDay } from "@/lib/taskDates";
import { taskInsights, taskKey, type TaskInsight } from "@/lib/taskGraph";
import { canWrite } from "@/lib/permissions";
import type { BandMember, Project, Task } from "@/types/models";

export type DashboardTask = { task: Task; insight: TaskInsight };

export type DashboardRelation = {
  task: Task;
  related: Task;
  people: BandMember[];
};

const PRIORITY = { high: 0, medium: 1, low: 2 };

function key(task: Task) {
  return taskKey(task.projectId, task.id);
}

export function personalDashboard({
  tasks,
  projects,
  members,
  userId,
  today,
}: {
  tasks: Task[];
  projects: Project[];
  members: BandMember[];
  userId: string | null;
  today: string;
}) {
  const projectIds = new Set(projects.map((project) => project.id));
  const live = tasks.filter((task) => task.projectId === null || projectIds.has(task.projectId));
  const insights = taskInsights(live);
  const membersById = new Map(members.filter(canWrite).map((member) => [member.id, member]));
  const dueKey = ({ insight }: DashboardTask) =>
    insight.dueDate ? taskDueDay(insight.dueDate) : null;
  const open = live
    .filter((task) => task.status !== "done")
    .map((task) => ({ task, insight: insights.get(key(task))! }))
    .sort((a, b) => {
      const byPriority = PRIORITY[a.insight.priority] - PRIORITY[b.insight.priority];
      return (
        (dueKey(a) ?? "9999").localeCompare(dueKey(b) ?? "9999") ||
        byPriority ||
        key(a.task).localeCompare(key(b.task))
      );
    });

  function isDue(item: DashboardTask) {
    const date = dueKey(item);
    return date !== null && date <= today;
  }

  function isAssigned(task: Task, id: string) {
    const response = task.responses[id]?.status;
    return task.assignedTo.includes(id) && response !== "declined" && response !== "closed";
  }

  function relation(task: Task, related: Task): DashboardRelation {
    const people = [...new Set(related.assignedTo)].flatMap((id) => {
      const member = membersById.get(id);
      return member && isAssigned(related, id) ? [member] : [];
    });
    return { task, related, people };
  }

  const mine =
    userId && membersById.has(userId) ? open.filter(({ task }) => isAssigned(task, userId)) : [];
  // Normalized deadlines represent days at UTC noon, independent of the viewer's DST.
  const through = taskDueDay(addHours(taskDateFromDay(today)!, 7 * 24));
  const pending: DashboardTask[] = [];
  const blocked: DashboardTask[] = [];
  const due: DashboardTask[] = [];
  const upcoming: DashboardTask[] = [];
  for (const item of mine) {
    const day = dueKey(item);
    if (userId && item.task.responses[userId]?.status === "pending") pending.push(item);
    else if (item.insight.blockers.length) blocked.push(item);
    else if (day && day <= through) due.push(item);
    else upcoming.push(item);
  }

  return {
    pending,
    due,
    upcoming,
    blocked,
    unassigned: open.filter(
      ({ task }) => !task.assignedTo.some((id) => membersById.has(id) && isAssigned(task, id)),
    ),
    waitingOn: mine.flatMap(({ task, insight }) =>
      insight.blockers.map((related) => relation(task, related)),
    ),
    waitingForMe: mine.flatMap(({ task, insight }) =>
      insight.dependents.map((related) => relation(task, related)),
    ),
    ledProjects: projects
      .filter(
        (project) =>
          userId &&
          membersById.has(userId) &&
          project.ownerId === userId &&
          project.status !== "done",
      )
      .map((project) => ({
        project,
        isDue: !!project.dueDate && taskDayInBand(project.dueDate) <= today,
        risks: open.filter(
          (item) =>
            item.task.projectId === project.id &&
            (isDue(item) || item.insight.priority === "high" || item.insight.blockers.length > 0),
        ),
      })),
  };
}
