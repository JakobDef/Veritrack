import { describe, expect, it } from "vitest";
import { personalDashboard } from "@/lib/personalDashboard";
import type { BandMember, Project, Task } from "@/types/models";

const friday = new Date("2026-12-18T12:00:00Z");
const member = (id: string, overrides: Partial<BandMember> = {}): BandMember => ({
  id,
  displayName: id,
  role: "",
  roleColor: "role-1",
  joinedAt: friday,
  status: "active",
  permissionRole: "member",
  photoURL: null,
  viaInviteCode: null,
  ...overrides,
});
const project = (id: string, ownerId: string): Project => ({
  id,
  ownerId,
  name: id,
  description: "",
  status: "active",
  color: "role-1",
  createdAt: friday,
  createdBy: ownerId,
  dueDate: null,
  categoryId: null,
});
const task = (id: string, overrides: Partial<Task> = {}): Task => ({
  id,
  title: id,
  description: "",
  status: "todo",
  assignedTo: [],
  dueDate: null,
  priority: "low",
  createdAt: friday,
  bandId: "band",
  projectId: null,
  createdBy: null,
  dependencies: [],
  responses: {},
  ...overrides,
});

describe("personalDashboard", () => {
  const members = [member("Alex"), member("Sam"), member("Kim")];
  const projects = [project("Audio", "Alex"), project("Promo", "Sam")];
  const guitar = task("Gitarrenspuren", { projectId: "Audio", assignedTo: ["Alex"] });
  const edit = task("Content Editing", {
    projectId: "Promo",
    assignedTo: ["Sam"],
    status: "in_progress",
    dependencies: [{ projectId: "Audio", taskId: guitar.id }],
  });
  const post = task("Social-Media-Post", {
    projectId: "Promo",
    assignedTo: ["Kim"],
    priority: "high",
    dueDate: friday,
    dependencies: [{ projectId: "Promo", taskId: edit.id }],
  });
  const today = "2026-12-18";
  const run = (userId: string, tasks = [post, guitar, edit]) =>
    personalDashboard({ tasks, projects, members, userId, today });

  it("also shows led projects for a second lead", () => {
    const shared = { ...project("Audio", "Sam"), ownerIds: ["Sam", "Alex"] };
    const dashboard = personalDashboard({
      tasks: [],
      members,
      projects: [shared],
      userId: "Alex",
      today,
    });
    expect(dashboard.ledProjects[0]?.project).toEqual(shared);
  });

  it("shows both directions and the effective Friday deadline across two projects", () => {
    const alex = run("Alex");
    expect(alex.due[0]?.insight).toMatchObject({
      dueDate: friday,
      dueSource: post,
      priority: "high",
    });
    expect(alex.waitingForMe[0]).toMatchObject({
      task: guitar,
      related: edit,
      people: [members[1]],
    });
    const sam = run("Sam");
    expect(sam.waitingOn[0]?.related).toBe(guitar);
    expect(sam.waitingForMe[0]?.related).toBe(post);
    expect(sam.ledProjects[0]?.risks.map(({ task }) => task.id)).toContain(post.id);
    expect(run("Kim").waitingOn[0]?.related).toBe(edit);
  });

  it("removes finished dependencies without changing already started work", () => {
    expect(run("Sam", [post, { ...guitar, status: "done" }, edit]).blocked).toEqual([]);
    expect(run("Sam", [post, { ...guitar, status: "done" }, edit]).due[0]?.task.status).toBe(
      "in_progress",
    );
    expect(run("Kim", [post, { ...edit, status: "done" }, guitar]).waitingOn).toEqual([]);
  });

  it("filters deleted projects and declined assignments and shows unstaffed prerequisites", () => {
    const unstaffed = task("Voraussetzung", { assignedTo: ["former", "viewer", "Kim"] });
    const pending = task("Anfrage", {
      assignedTo: ["Alex"],
      responses: { Alex: { status: "pending", reason: "" } },
      dependencies: [{ projectId: null, taskId: unstaffed.id }],
    });
    const result = personalDashboard({
      tasks: [
        pending,
        unstaffed,
        task("Verwaist", { projectId: "deleted", assignedTo: ["Alex"] }),
        task("Abgelehnt", {
          assignedTo: ["Alex"],
          responses: { Alex: { status: "declined", reason: "" } },
        }),
      ],
      projects,
      today,
      userId: "Alex",
      members: [
        ...members.slice(0, 2),
        member("Kim", { status: "invited" }),
        member("viewer", { permissionRole: "viewer" }),
      ],
    });
    expect(result.blocked.map(({ task }) => task.id)).toEqual([pending.id]);
    expect(result.upcoming).toEqual([]);
    expect(result.waitingOn[0]?.people).toEqual([]);
    expect(result.unassigned.map(({ task }) => task.id)).toEqual(["Abgelehnt", unstaffed.id]);
  });

  it("orders by deadline before priority and includes the seventh day across a year change", () => {
    const mine = (id: string, day: string | null, priority: Task["priority"] = "low") =>
      task(id, {
        assignedTo: ["Alex"],
        dueDate: day ? new Date(day + "T12:00:00Z") : null,
        priority,
      });
    const result = personalDashboard({
      tasks: [
        mine("Ohne Frist", null, "high"),
        mine("Später", "2027-01-03", "high"),
        mine("Tag 8", "2027-01-02"),
        mine("Tag 7", "2027-01-01", "high"),
        mine("Heute", "2026-12-25"),
        mine("Wichtig", "2026-12-25", "high"),
        mine("Überfällig", "2026-12-24"),
      ],
      projects,
      members,
      userId: "Alex",
      today: "2026-12-25",
    });
    expect(result.due.map(({ task }) => task.id)).toEqual([
      "Überfällig",
      "Wichtig",
      "Heute",
      "Tag 7",
    ]);
    expect(result.upcoming.map(({ task }) => task.id)).toEqual(["Tag 8", "Später", "Ohne Frist"]);
    expect(result.ledProjects[0]?.risks).toEqual([]);
  });

  it("shows each personal task once and keeps only open work without a responsible writer in unassigned", () => {
    const result = run("Alex", [
      task("Ohne", { priority: "high" }),
      task("Erledigt", { status: "done" }),
      task("Übernommen", { assignedTo: ["Sam"] }),
      task("Angefragt", {
        assignedTo: ["Sam"],
        responses: { Sam: { status: "pending", reason: "" } },
      }),
      task("Geschlossen", {
        assignedTo: ["Sam"],
        responses: { Sam: { status: "closed", reason: "" } },
        dueDate: friday,
      }),
      task("Blockiert", {
        assignedTo: ["Alex"],
        dueDate: friday,
        dependencies: [{ projectId: null, taskId: "Ohne" }],
      }),
      task("Bestätigung", {
        assignedTo: ["Alex"],
        responses: { Alex: { status: "pending", reason: "" } },
      }),
      task("Jetzt", { assignedTo: ["Alex"], dueDate: friday }),
      task("Danach", { assignedTo: ["Alex"] }),
    ]);
    expect(result.unassigned.map(({ task }) => task.id)).toEqual(["Ohne", "Geschlossen"]);
    expect(result.unassigned[0]?.insight.dueDate).toBe(friday);
    expect(
      [result.due, result.upcoming, result.blocked].map((group) =>
        group.map(({ task }) => task.id),
      ),
    ).toEqual([["Jetzt"], ["Bestätigung", "Danach"], ["Blockiert"]]);
  });

  it("moves a sole assignee’s work to unassigned after demotion to viewer", () => {
    const result = personalDashboard({
      tasks: [guitar],
      projects,
      userId: "Alex",
      today,
      members: [member("Alex", { permissionRole: "viewer" })],
    });
    expect(result.unassigned.map(({ task }) => task)).toEqual([guitar]);
    expect(result.upcoming).toEqual([]);
    expect(result.ledProjects).toEqual([]);
  });

  it("keeps stable ordering for equal priorities and dates", () => {
    const first = task("A", { assignedTo: ["Alex"] });
    const last = task("Z", { assignedTo: ["Alex"] });
    expect(run("Alex", [last, first]).upcoming.map(({ task }) => task.id)).toEqual(["A", "Z"]);
  });

  it("keeps the complete personal list and flags an owned project deadline without task assignments", () => {
    const tasks = Array.from({ length: 10 }, (_, index) =>
      task(`Aufgabe ${index}`, { assignedTo: ["Alex"] }),
    );
    const result = personalDashboard({
      tasks,
      members,
      projects: [{ ...projects[0]!, dueDate: friday }],
      userId: "Alex",
      today,
    });
    expect(result.upcoming).toHaveLength(10);
    expect(result.ledProjects[0]).toMatchObject({ isDue: true, risks: [] });
  });
});
