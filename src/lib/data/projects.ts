"use client";

import { addDoc, deleteDoc, serverTimestamp, updateDoc } from "firebase/firestore";
import { UNCATEGORIZED_COLOR } from "@/lib/categoryColors";
import { projectDoc, projectsCol } from "@/lib/firebase/paths";
import type { ProjectStatus } from "@/types/models";

export type ProjectInput = {
  name: string;
  description?: string;
  status?: ProjectStatus;
  dueDate?: Date | null;
  categoryId?: string | null;
  ownerIds?: string[];
};

export async function createProject(
  bandId: string,
  createdBy: string,
  input: ProjectInput,
): Promise<string> {
  const ref = await addDoc(projectsCol(bandId).withConverter(null), {
    name: input.name.trim(),
    description: input.description?.trim() ?? "",
    status: input.status ?? "active",
    // Older rules still require a string. Reads derive the live color from the category.
    color: UNCATEGORIZED_COLOR,
    createdAt: serverTimestamp(),
    createdBy,
    dueDate: input.dueDate ?? null,
    categoryId: input.categoryId ?? null,
    ownerIds: input.ownerIds ?? [],
    ownerId: input.ownerIds?.[0] ?? null,
  });
  return ref.id;
}

export async function updateProject(
  bandId: string,
  projectId: string,
  input: Partial<ProjectInput>,
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (input.name !== undefined) payload.name = input.name.trim();
  if (input.description !== undefined) payload.description = input.description.trim();
  if (input.status !== undefined) payload.status = input.status;
  if (input.dueDate !== undefined) payload.dueDate = input.dueDate;
  if (input.categoryId !== undefined) payload.categoryId = input.categoryId;
  if (input.ownerIds !== undefined) {
    payload.ownerIds = input.ownerIds;
    payload.ownerId = input.ownerIds[0] ?? null;
  }
  if (Object.keys(payload).length === 0) return;
  await updateDoc(projectDoc(bandId, projectId).withConverter(null), payload);
}

/**
 * Removes the project document. Its tasks subcollection is deliberately left
 * behind: a client cannot delete a subcollection atomically, and orphan tasks
 * are unreachable anyway. Time entries are kept on purpose so tracked hours
 * survive a deleted project.
 */
export async function deleteProject(bandId: string, projectId: string): Promise<void> {
  await deleteDoc(projectDoc(bandId, projectId));
}
