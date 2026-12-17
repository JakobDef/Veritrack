export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function assert(ok, message, status = 400) {
  if (!ok) throw new RequestError(status, message);
}

export const validId = (id) =>
  typeof id === "string" &&
  id.length > 0 &&
  id.length <= 512 &&
  id !== "." &&
  id !== ".." &&
  !id.includes("/") &&
  !/^__.*__$/.test(id);

const validProjectId = (id) => id === null || validId(id);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const statuses = ["todo", "in_progress", "done"];
const priorities = ["low", "medium", "high"];

export function parseTaskRequest(body) {
  assert(isObject(body), "Ungültige Anfrage.");
  const { action, bandId, projectId, taskId, input, status, reason } = body;
  assert(["create", "update", "delete", "respond"].includes(action), "Unbekannte Aktion.");
  assert(validId(bandId) && validProjectId(projectId), "Ungültiger Projektpfad.");
  if (action !== "create") assert(validId(taskId), "Ungültige Aufgabe.");
  if (action === "respond") {
    assert(status === "accepted" || status === "declined", "Ungültige Rückmeldung.");
    assert(
      reason === undefined || (typeof reason === "string" && reason.length <= 1000),
      "Der Grund darf höchstens 1000 Zeichen lang sein.",
    );
    return {
      action,
      bandId,
      projectId,
      taskId,
      status,
      reason: status === "declined" ? (reason ?? "").trim() : "",
    };
  }
  if (action === "delete") return { action, bandId, projectId, taskId };
  assert(isObject(input), "Aufgabendaten fehlen.");
  const patch = {};
  if (action === "create" || input.title !== undefined) {
    assert(
      typeof input.title === "string" && input.title.trim() && input.title.length <= 250,
      "Der Titel muss 1 bis 250 Zeichen lang sein.",
    );
    patch.title = input.title.trim();
  }
  if (input.description !== undefined) {
    assert(
      typeof input.description === "string" && input.description.length <= 10000,
      "Die Beschreibung darf höchstens 10000 Zeichen enthalten.",
    );
    patch.description = input.description.trim();
  }
  if (input.status !== undefined) {
    assert(statuses.includes(input.status), "Ungültiger Aufgabenstatus.");
    patch.status = input.status;
  }
  if (input.priority !== undefined) {
    assert(priorities.includes(input.priority), "Ungültige Priorität.");
    patch.priority = input.priority;
  }
  if (input.dueDate !== undefined) {
    assert(
      input.dueDate === null ||
        (typeof input.dueDate === "string" && Number.isFinite(Date.parse(input.dueDate))),
      "Ungültige Frist.",
    );
    patch.dueDate = input.dueDate === null ? null : new Date(input.dueDate);
  }
  if (input.assignedTo !== undefined) {
    assert(
      Array.isArray(input.assignedTo) &&
        input.assignedTo.length <= 100 &&
        input.assignedTo.every(validId),
      "Ungültige Zuweisung.",
    );
    patch.assignedTo = [...new Set(input.assignedTo)];
  }
  if (input.dependencies !== undefined) {
    assert(
      Array.isArray(input.dependencies) && input.dependencies.length <= 100,
      "Ungültige Voraussetzungen.",
    );
    const unique = new Map();
    for (const reference of input.dependencies) {
      assert(
        isObject(reference) &&
          Object.keys(reference).every((key) => key === "projectId" || key === "taskId") &&
          validProjectId(reference.projectId) &&
          validId(reference.taskId),
        "Ungültige Voraussetzung.",
      );
      unique.set(JSON.stringify([reference.projectId, reference.taskId]), {
        projectId: reference.projectId,
        taskId: reference.taskId,
      });
    }
    patch.dependencies = [...unique.values()];
  }
  return { action, bandId, projectId, taskId, patch };
}
