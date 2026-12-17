import { test } from "node:test";
import assert from "node:assert/strict";
import { hasDependencyCycle, isBlocked, taskKey } from "./task-graph.mjs";
import { parseTaskRequest } from "./task-input.mjs";

const a = { taskId: "a", projectId: null };
const b = { taskId: "a", projectId: "project" };
const c = { taskId: "c", projectId: "project" };

test("edge validation distinguishes identical document ids across project paths", () => {
  const tasks = new Map([
    [taskKey(a), { dependencies: [b] }],
    [taskKey(b), { dependencies: [c] }],
    [taskKey(c), { dependencies: [] }],
  ]);
  assert.equal(hasDependencyCycle(tasks, taskKey(a)), false);
  tasks.get(taskKey(c)).dependencies = [a];
  assert.equal(hasDependencyCycle(tasks, taskKey(a)), true);
});

test("open prerequisites block completion and deleted prerequisites are ignored", () => {
  const task = { dependencies: [a, b] };
  const tasks = new Map([[taskKey(a), { status: "in_progress" }]]);
  assert.equal(isBlocked(task, tasks), true);
  tasks.get(taskKey(a)).status = "done";
  assert.equal(isBlocked(task, tasks), false);
});

test("dependency inputs cannot address another band, even with a matching id", () => {
  assert.throws(
    () =>
      parseTaskRequest({
        action: "update",
        bandId: "local",
        projectId: null,
        taskId: a.taskId,
        input: { dependencies: [{ ...b, bandId: "other" }] },
      }),
    /Ungültige Voraussetzung/,
  );
});

test("a task cannot be its own prerequisite", () => {
  const tasks = new Map([[taskKey(a), { dependencies: [a] }]]);
  assert.equal(hasDependencyCycle(tasks, taskKey(a)), true);
});
