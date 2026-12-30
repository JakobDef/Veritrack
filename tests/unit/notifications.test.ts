import { describe, expect, it } from "vitest";
import { inDeadlineWindow, personalNotices } from "@/lib/notifications";
import { taskDateFromDay } from "@/lib/taskDates";
import type { Project, Task } from "@/types/models";

const createdAt = new Date("2026-03-20T12:00:00Z");
const base = {
  id: "task",
  bandId: "band",
  projectId: null,
  title: "Video schneiden",
  description: "",
  status: "todo",
  assignedTo: ["sam"],
  createdBy: "alex",
  responses: {},
  dependencies: [],
  priority: "medium",
  createdAt,
  dueDate: taskDateFromDay("2026-03-30"),
} satisfies Task;
const project = {
  id: "project",
  name: "Release",
  ownerId: "sam",
  dueDate: taskDateFromDay("2026-03-30"),
  status: "active",
  description: "",
  color: "role-1",
  createdAt,
  createdBy: "alex",
  categoryId: null,
} satisfies Project;

const notices = (tasks: Task[], overrides: Partial<Parameters<typeof personalNotices>[0]> = {}) =>
  personalNotices({
    bandId: "band",
    userId: "sam",
    today: "2026-03-23",
    leadDays: 7,
    projects: [],
    tasks,
    ...overrides,
  });

describe("in-app notices", () => {
  it("uses calendar days across daylight saving and keeps the due day inclusive", () => {
    expect(inDeadlineWindow("2026-03-30", "2026-03-23", 7)).toBe(true);
    expect(inDeadlineWindow("2026-03-30", "2026-03-22", 7)).toBe(false);
    expect(inDeadlineWindow("2026-03-30", "2026-03-30", 0)).toBe(true);
    expect(inDeadlineWindow("2026-03-30", "2026-03-31", 7)).toBe(false);
    expect(inDeadlineWindow("2026-03-30", "2026-03-30", null)).toBe(false);
  });

  it("folds a nearby deadline into a same-day assignment without another due reminder", () => {
    const task = {
      ...base,
      assignmentNoticeKeys: { sam: "2026-03-23T12:00:00Z" },
    } satisfies Task;
    const items = notices([task]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "task_assigned",
      detail: expect.stringContaining("Fällig am"),
    });
    expect(items[0]?.createdAt).toEqual(new Date("2026-03-23T12:00:00Z"));
    expect(notices([task], { userId: "alex" })).toEqual([]);
    expect(notices([task], { today: "2026-03-24" }).map((item) => item.kind)).toEqual([
      "task_assigned", "task_due",
    ]);
    expect(notices([{ ...task, responses: { sam: { status: "declined", reason: "" } } }])).toEqual([]);
  });

  it("renews keys when a task is reassigned or rescheduled and keeps old dates out", () => {
    const first = notices([{ ...base, assignmentNoticeKeys: { sam: "1" } }]);
    const second = notices([{ ...base, assignmentNoticeKeys: { sam: "2" } }]);
    expect(first.find((item) => item.kind === "task_assigned")?.id).not.toEqual(
      second.find((item) => item.kind === "task_assigned")?.id,
    );
    const rescheduled = notices([{ ...base, dueDate: taskDateFromDay("2026-03-29") }]);
    expect(first.find((item) => item.kind === "task_due")?.id).not.toEqual(rescheduled[0]?.id);
    expect(notices([{ ...base, status: "done" }])).toEqual([]);
    expect(notices([{ ...base, projectId: "deleted" }])).toEqual([]);
    expect(notices([{ ...base, assignedTo: [] }])).toEqual([]);
  });

  it("notifies co-leads and treats an empty list as cleared even with a legacy owner", () => {
    const projects = [{ ...project, ownerIds: ["alex", "sam"] }];
    expect(notices([], { projects })[0]?.kind).toBe("project_due");
    expect(notices([], { projects, userId: "alex" })[0]?.kind).toBe("project_due");
    expect(notices([], { projects: [{ ...project, ownerIds: [] }] })).toEqual([]);
  });

  it("reports deadlines only to the project owner and only while the project is open", () => {
    expect(notices([], { projects: [project] })[0]?.kind).toBe("project_due");
    expect(notices([], { projects: [project], userId: "alex" })).toEqual([]);
    expect(notices([], { projects: [{ ...project, status: "done" }] })).toEqual([]);
  });

  it("shows a release only after prerequisites finish and can show a fresh release after re-completion", () => {
    const task: Task = { ...base, dependencies: [{ projectId: null, taskId: "prerequisite" }] };
    const prerequisite: Task = {
      ...base,
      id: "prerequisite",
      assignedTo: ["alex"],
      status: "done",
      completedAt: createdAt,
    };
    const released = notices([task, prerequisite]);
    const reopened = notices([task, { ...prerequisite, status: "in_progress" }]);
    const completedAgain = notices([
      task,
      { ...prerequisite, completedAt: new Date("2026-03-23T12:00:00Z") },
    ]);
    expect(released.find((item) => item.kind === "task_released")).toBeDefined();
    expect(reopened.some((item) => item.kind === "task_released")).toBe(false);
    expect(completedAgain.find((item) => item.kind === "task_released")?.id).not.toEqual(
      released.find((item) => item.kind === "task_released")?.id,
    );
  });
});
