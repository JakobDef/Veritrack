"use client";

import { auth } from "@/lib/firebase/client";
import type { TaskPriority, TaskReference, TaskStatus } from "@/types/models";

export type TaskInput = {
  title: string;
  description?: string;
  status?: TaskStatus;
  assignedTo?: string[];
  dueDate?: Date | null;
  priority?: TaskPriority;
  dependencies?: TaskReference[];
};

async function requestTaskMutation(
  action: "create" | "update" | "delete" | "respond",
  bandId: string,
  projectId: string | null,
  details: Record<string, unknown> = {},
): Promise<{ id: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error("Bitte melde dich erneut an.");
  const baseUrl =
    process.env.NEXT_PUBLIC_TASK_API_URL ||
    (process.env.NEXT_PUBLIC_USE_EMULATOR === "true" ? "http://localhost:8787" : "");
  if (!baseUrl) throw new Error("Der Aufgabendienst ist nicht eingerichtet.");

  let response: Response;
  try {
    response = await fetch(new URL("/tasks/mutate", baseUrl), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await user.getIdToken()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action, bandId, projectId, ...details }),
    });
  } catch {
    throw new Error("Der Aufgabendienst ist nicht erreichbar.");
  }

  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.id !== "string") {
    throw new Error(result?.error ?? "Die Aufgabe konnte nicht geändert werden.");
  }
  return result;
}

export async function createTask(
  bandId: string,
  projectId: string | null,
  input: TaskInput,
): Promise<string> {
  const { id } = await requestTaskMutation("create", bandId, projectId, { input });
  return id;
}

export async function updateTask(
  bandId: string,
  projectId: string | null,
  taskId: string,
  input: Partial<TaskInput>,
): Promise<void> {
  await requestTaskMutation("update", bandId, projectId, { taskId, input });
}

export async function moveTask(
  bandId: string,
  projectId: string | null,
  taskId: string,
  status: TaskStatus,
): Promise<void> {
  await updateTask(bandId, projectId, taskId, { status });
}

export async function deleteTask(
  bandId: string,
  projectId: string | null,
  taskId: string,
): Promise<void> {
  await requestTaskMutation("delete", bandId, projectId, { taskId });
}

export async function respondToTask(
  bandId: string,
  projectId: string | null,
  taskId: string,
  status: "accepted" | "declined",
  reason?: string,
): Promise<void> {
  await requestTaskMutation("respond", bandId, projectId, { taskId, status, reason });
}
