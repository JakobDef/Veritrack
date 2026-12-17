import { createServer } from "node:http";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { parseTaskRequest, RequestError } from "./task-input.mjs";
import { mutateTask } from "./task-workflow.mjs";

const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
if (!projectId) throw new Error("Setze GCLOUD_PROJECT auf das benutzte Firebase-Projekt.");
const auth = getAuth(initializeApp({ projectId }));
const db = getFirestore();
const port = Number(process.env.PORT ?? 8787);
const allowedOrigins = new Set(
  (process.env.TASK_API_ORIGIN ?? "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);
const host = process.env.TASK_API_HOST ?? "127.0.0.1";

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 64 * 1024) throw new RequestError(413, "Die Anfrage ist zu groß.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RequestError(400, "Ungültige Anfrage.");
  }
}

function send(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

createServer(async (request, response) => {
  response.setHeader("Vary", "Origin");
  const origin = request.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  }
  if (request.url !== "/tasks/mutate") return send(response, 404, { error: "Unbekannte Route." });
  if (request.method === "OPTIONS") {
    response.writeHead(204).end();
    return;
  }
  if (request.method !== "POST") return send(response, 405, { error: "Ungültige Methode." });
  try {
    const bearer = request.headers.authorization;
    if (!bearer?.startsWith("Bearer ")) throw new RequestError(401, "Bitte melde dich erneut an.");
    const decoded = await auth.verifyIdToken(bearer.slice(7)).catch(() => {
      throw new RequestError(401, "Bitte melde dich erneut an.");
    });
    const mutation = parseTaskRequest(await readJson(request));
    send(response, 200, await mutateTask(db, decoded.uid, mutation));
  } catch (error) {
    if (error instanceof RequestError)
      return send(response, error.status, { error: error.message });
    console.error("Task mutation failed", error);
    send(response, 500, { error: "Die Aufgabe konnte nicht geändert werden." });
  }
}).listen(port, host, () => {
  console.log(`Veritrack-Aufgabendienst läuft auf ${host}:${port}.`);
});
