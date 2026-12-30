import type { Task } from "@/types/models";

/** Historical declined or closed assignments stay inactive until explicitly removed. */
export function isTaskAssignee(task: Task, id: string) {
  const status = task.responses[id]?.status;
  return task.assignedTo.includes(id) && status !== "declined" && status !== "closed";
}
