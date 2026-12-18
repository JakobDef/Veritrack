import { test } from "node:test";
import assert from "node:assert/strict";
import { authorize, parseTarget, uploadMaxBytes, validateFile } from "./access.mjs";

const target = parseTarget({
  action: "list",
  bandId: "band",
  projectId: "project",
  taskId: "task",
});
const field = (stringValue) => ({ stringValue });

function firebase({
  role = "member",
  status = "active",
  absent = null,
  version = "2026-12-17T10:00:00Z",
  taskBand = "band",
} = {}) {
  const reads = [];
  return {
    reads,
    async request(url, options) {
      const current = new URL(url);
      if (current.hostname === "identitytoolkit.googleapis.com") {
        assert.equal(JSON.parse(options.body).idToken, "firebase-token");
        return Response.json({ users: [{ localId: "user" }] });
      }
      assert.equal(options.headers.Authorization, "Bearer firebase-token");
      const path = current.pathname.split("/documents/")[1];
      reads.push(path);
      if (path === absent) return Response.json({}, { status: 404 });
      if (path === "bands/band/members/user") {
        return Response.json({ fields: { status: field(status), permissionRole: field(role) } });
      }
      if (path.endsWith("/tasks/task")) {
        return Response.json({
          createTime: version,
          fields: {
            bandId: field(taskBand),
            projectId: path.includes("/projects/") ? field("project") : { nullValue: null },
            createdAt: { timestampValue: "ignored" },
          },
        });
      }
      return Response.json({ fields: {} });
    },
  };
}

function check(request, scope = target) {
  return authorize({
    token: "firebase-token",
    target: scope,
    project: "demo-veritrack",
    apiKey: "test-key",
    request,
  });
}

test("viewers can list and download, while mutation authorization requires a writer", async () => {
  const { request } = firebase({ role: "viewer" });
  await check(request);
  await check(request, { ...target, action: "download" });
  await assert.rejects(check(request, { ...target, action: "upload" }), { status: 403 });
  await assert.rejects(check(request, { ...target, action: "delete" }), { status: 403 });
});

test("nonmembers, revoked members, missing projects and deleted tasks are denied", async () => {
  for (const [options, code] of [
    [{ absent: "bands/band/members/user" }, 404],
    [{ status: "invited" }, 403],
    [{ absent: "bands/band" }, 404],
    [{ absent: "bands/band/projects/project" }, 404],
    [{ absent: "bands/band/projects/project/tasks/task" }, 404],
    [{ taskBand: "another-band" }, 404],
  ]) {
    await assert.rejects(check(firebase(options).request), { status: code });
  }
});

test("standalone path and task generation come from Firestore, not client-createdAt", async () => {
  const version = "2026-12-17T10:01:00Z";
  const { request, reads } = firebase({ version });
  assert.deepEqual(await check(request, { ...target, projectId: null }), {
    uid: "user",
    taskVersion: version,
  });
  assert.deepEqual(reads.sort(), [
    "bands/band",
    "bands/band/members/user",
    "bands/band/tasks/task",
  ]);
});

test("validation rejects unsafe IDs and attachment paths", () => {
  for (const bandId of ["", "..", "x/y"])
    assert.throws(() => parseTarget({ ...target, bandId }), { status: 400 });
  assert.throws(() => parseTarget({ ...target, action: "download", attachmentId: "../other" }), {
    status: 400,
  });
});

test("file validation checks size, allowlist and signature", async () => {
  const pdf = new File(["%PDF-1.6"], "Probe.pdf");
  assert.deepEqual(await validateFile(pdf), {
    name: "Probe.pdf",
    type: "application/pdf",
    size: pdf.size,
  });
  await assert.rejects(validateFile(new File(["<html>"], "Probe.pdf")), { status: 415 });
  await assert.rejects(validateFile(new File(["<svg>"], "Probe.svg")), { status: 415 });
  await assert.rejects(
    validateFile({ name: "Probe.pdf", size: uploadMaxBytes + 1, slice: pdf.slice }),
    { status: 413 },
  );
});
