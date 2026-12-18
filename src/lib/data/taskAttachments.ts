"use client";

import { auth } from "@/lib/firebase/client";
import type { Task } from "@/types/models";

export const taskAttachmentsEnabled = !!process.env.NEXT_PUBLIC_TASK_ATTACHMENTS_URL;

type Location = Pick<Task, "bandId" | "projectId" | "id">;

export type TaskAttachment = {
  id: string;
  name: string;
  size: number;
  contentType: string;
  uploadedAt: string;
  uploadedBy: string;
};

export type TaskAttachmentList = { attachments: TaskAttachment[]; remainingBytes: number };

async function request<T>(
  body: FormData | Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const endpoint = process.env.NEXT_PUBLIC_TASK_ATTACHMENTS_URL;
  const user = auth.currentUser;
  if (!endpoint || !user) throw new Error("Dateianhänge sind gerade nicht verfügbar.");
  const attachmentBody = body instanceof FormData;
  const headers = new Headers({ Authorization: `Bearer ${await user.getIdToken()}` });
  if (!attachmentBody) headers.set("Content-Type", "application/json");
  const response = await fetch(endpoint, {
    method: "POST",
    body: attachmentBody ? body : JSON.stringify(body),
    headers,
    signal,
    cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new Error(
      typeof result?.error === "string"
        ? result.error
        : "Dateianhänge sind gerade nicht verfügbar.",
    );
  }
  return result as T;
}

function location(task: Location) {
  return { bandId: task.bandId, projectId: task.projectId, taskId: task.id };
}

export function listTaskAttachments(task: Location, signal: AbortSignal) {
  return request<TaskAttachmentList>({ ...location(task), action: "list" }, signal);
}

export function uploadTaskAttachment(task: Location, file: File) {
  const body = new FormData();
  for (const [key, value] of Object.entries(location(task))) body.set(key, value ?? "");
  body.set("action", "upload");
  body.set("file", file);
  return request<{ attachment: TaskAttachment }>(body);
}

export function downloadTaskAttachment(task: Location, attachmentId: string) {
  return request<{ url: string }>({ ...location(task), action: "download", attachmentId });
}

export function deleteTaskAttachment(task: Location, attachmentId: string) {
  return request<{ id: string }>({ ...location(task), action: "delete", attachmentId });
}
