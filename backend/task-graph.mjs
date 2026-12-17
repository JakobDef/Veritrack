export const taskKey = ({ projectId, taskId }) => JSON.stringify([projectId, taskId]);

export function hasDependencyCycle(tasks, start) {
  const visited = new Set();
  const active = new Set();
  const stack = [{ key: start, leaving: false }];
  while (stack.length) {
    const { key, leaving } = stack.pop();
    if (leaving) {
      active.delete(key);
      continue;
    }
    if (active.has(key)) return true;
    if (visited.has(key)) continue;
    visited.add(key);
    active.add(key);
    stack.push({ key, leaving: true });
    for (const reference of tasks.get(key)?.dependencies ?? []) {
      stack.push({ key: taskKey(reference), leaving: false });
    }
  }
  return false;
}

export function isBlocked(task, tasks) {
  return (task.dependencies ?? []).some((reference) => {
    const prerequisite = tasks.get(taskKey(reference));
    return prerequisite && prerequisite.status !== "done";
  });
}
