import { dependencyGroups } from "@/lib/dependencyGroups";
import { describe, expect, it } from "vitest";
import { comparePersonalTasks, taskInsights, taskKey } from "@/lib/taskGraph";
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
  it("sorts personal work by inherited deadline, priority and identity, with undated work last", () => {
    const earlier = task("early", { dueDate: new Date(2026, 11, 17) });
    const later = task("later", { dueDate: new Date(2026, 11, 19), priority: "high" });
    const sameDay = task("same", { dueDate: friday });
    const undated = task("urgent", { priority: "high" });
    const copy = task("tracks", { projectId: "album" });
    const column = [copy, undated, sameDay, later, tracks, earlier];
    const insights = taskInsights([...column, edit, post]);
    expect(column.sort((a, b) => comparePersonalTasks(a, b, insights))).toEqual([
      earlier,
      tracks,
      sameDay,
      later,
      undated,
      copy,
    ]);
    expect([copy, earlier].sort((a, b) => comparePersonalTasks(a, b, new Map()))).toEqual([
      earlier,
      copy,
    ]);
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

describe("dependency picker", () => {
  const projects = ["Tour", "Studio"].map((id) => ({
    id,
    name: id,
    categoryId: "release",
    ownerId: null,
    description: "",
    status: "active" as const,
    color: "role-1",
    createdAt: new Date(0),
    createdBy: "Alex",
    dueDate: null,
  }));
  const categories = [{ id: "release", name: "Veröffentlichung" }];
  const editing = task("Mix", { projectId: "Tour" });
  const tasks = [
    editing,
    task("Mix"),
    task("Mix", { projectId: "Studio" }),
    task("Alte Version", { projectId: "Studio", status: "done" }),
    task("Probe", { projectId: "Tour" }),
    task("Archiv", { projectId: "removed" }),
  ];
  const find = (text: string) =>
    dependencyGroups(tasks, projects, categories, "Studio", editing, text);

  it("puts the current project first, keeps standalone tasks and excludes only the edited reference and orphans", () => {
    expect(find("").map((g) => [g.name, g.items.map((t) => t.id)])).toEqual([
      ["Studio", ["Mix", "Alte Version"]],
      ["Tour", ["Probe"]],
      ["Ohne Projekt", ["Mix"]],
    ]);
  });
  it("combines category, project and task searches independent of case and word order", () => {
    expect(find(" MIX veröffentlichung stu ").map((g) => g.items)).toEqual([[tasks[2]]]);
    expect(find("ohne mix").map((g) => g.id)).toEqual([null]);
    expect(find("Tour Mix")).toEqual([]);
  });
});
