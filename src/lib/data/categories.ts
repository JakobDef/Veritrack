"use client";

import { addDoc, deleteDoc, updateDoc } from "firebase/firestore";
import type { RoleColorKey } from "@/lib/roleColors";
import { categoriesCol, categoryDoc } from "@/lib/firebase/paths";

export async function saveCategory(
  bandId: string,
  name: string,
  categoryId: string | null,
  color: RoleColorKey,
) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Bitte gib einen Kategorienamen ein.");
  if (categoryId === null) {
    await addDoc(categoriesCol(bandId).withConverter(null), { name: trimmed, color });
  } else {
    await updateDoc(categoryDoc(bandId, categoryId).withConverter(null), { name: trimmed, color });
  }
}

export async function deleteCategory(bandId: string, categoryId: string) {
  await deleteDoc(categoryDoc(bandId, categoryId));
}
