import type { Task, TaskPriority } from "@/types/models";

export function taskKey(projectId: string | null, id: string) {
  return JSON.stringify([projectId, id]);
}

const rank = { low: 0, medium: 1, high: 2 };

export type TaskInsight = {
  blockers: Task[];
  dependents: Task[];
  priority: TaskPriority;
  dueDate: Date | null;
  source: Task | null;
  dueSource: Task | null;
};

/** The personal board and dashboard use the same effective dates and priorities. */
export function comparePersonalTasks(a: Task, b: Task, insights: ReadonlyMap<string, TaskInsight>) {
  const aKey = taskKey(a.projectId, a.id);
  const bKey = taskKey(b.projectId, b.id);
  const left = insights.get(aKey) ?? a;
  const right = insights.get(bKey) ?? b;
  return (
    (left.dueDate?.getTime() ?? Infinity) - (right.dueDate?.getTime() ?? Infinity) ||
    rank[right.priority] - rank[left.priority] ||
    aKey.localeCompare(bKey)
  );
}

/** Only unfinished chains pass urgency upstream. Call with one band's live project tasks and standalone tasks. */
export function taskInsights(tasks: Task[]) {
  const keyOf = (task: Task) => taskKey(task.projectId, task.id);
  const byKey = new Map(tasks.map((task) => [keyOf(task), task]));
  const result = new Map<string, TaskInsight>();
  for (const task of tasks) {
    result.set(keyOf(task), {
      blockers: [],
      dependents: [],
      priority: task.priority,
      dueDate: task.dueDate,
      source: null,
      dueSource: null,
    });
  }
  for (const task of tasks) {
    if (task.status === "done") continue;
    const insight = result.get(keyOf(task))!;
    for (const ref of task.dependencies) {
      const key = taskKey(ref.projectId, ref.taskId);
      const blocker = byKey.get(key);
      if (!blocker || blocker.status === "done") continue;
      insight.blockers.push(blocker);
      result.get(key)!.dependents.push(task);
    }
  }
  for (const task of tasks) {
    const key = keyOf(task);
    const insight = result.get(key)!;
    const seen = new Set([key]);
    const stack = [...insight.dependents];
    while (stack.length) {
      const next = stack.pop()!;
      const nextKey = keyOf(next);
      if (seen.has(nextKey)) continue;
      seen.add(nextKey);
      if (rank[next.priority] > rank[insight.priority]) {
        insight.priority = next.priority;
        insight.source = next;
      }
      if (next.dueDate && (!insight.dueDate || next.dueDate < insight.dueDate)) {
        insight.dueDate = next.dueDate;
        insight.dueSource = next;
      }
      stack.push(...result.get(nextKey)!.dependents);
    }
    insight.source ??= insight.dueSource;
  }
  return result;
}
