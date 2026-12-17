import { describe, expect, it } from "vitest";
import { taskInsights, taskKey } from "@/lib/taskGraph";
import type { Task } from "@/types/models";

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id,
    title: id,
    projectId: null,
    bandId: "band",
    status: "todo",
    priority: "low",
    dueDate: null,
    createdAt: new Date(0),
    description: "",
    assignedTo: [],
    responses: {},
    createdBy: null,
    dependencies: [],
    ...fields,
  };
}
const ref = (task: Task) => ({ projectId: task.projectId, taskId: task.id });

describe("task urgency", () => {
  const tracks = task("tracks");
  const edit = task("edit", { dependencies: [ref(tracks)] });
  const friday = new Date(2026, 11, 18, 12);
  const post = task("post", { priority: "high", dueDate: friday, dependencies: [ref(edit)] });
  it("passes urgency two steps upstream without changing stored priority", () => {
    const insight = taskInsights([tracks, edit, post]).get(taskKey(null, "tracks"));
    expect(insight).toMatchObject({
      priority: "high",
      dueDate: friday,
      source: post,
      dependents: [edit],
    });
    expect(tracks.priority).toBe("low");
  });
  it("cuts propagation at a completed intermediate step", () => {
    const insights = taskInsights([tracks, { ...edit, status: "done" }, post]);
    expect(insights.get(taskKey(null, "tracks"))?.source).toBeNull();
    expect(insights.get(taskKey(null, "post"))?.blockers).toEqual([]);
  });
  it("distinguishes identical ids in different project paths", () => {
    const copy = task("tracks", { projectId: "album" });
    const insights = taskInsights([copy, tracks, edit]);
    expect(insights.get(taskKey("album", "tracks"))?.dependents).toEqual([]);
    expect(insights.get(taskKey(null, "edit"))?.blockers).toEqual([tracks]);
  });
  it("accounts for deadline and priority from different successors", () => {
    const photo = task("photo", { dueDate: new Date(2026, 11, 17), dependencies: [ref(tracks)] });
    const data = taskInsights([tracks, edit, post, photo]).get(taskKey(null, "tracks"));
    expect(data).toMatchObject({ source: post, dueSource: photo, dueDate: photo.dueDate });
  });
  it("ignores deleted or filtered successors", () => {
    const data = taskInsights([tracks, edit]).get(taskKey(null, "tracks"));
    expect(data).toMatchObject({ source: null, dueDate: null, priority: "low" });
  });
});
