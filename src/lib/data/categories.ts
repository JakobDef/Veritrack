"use client";

import { addDoc, deleteDoc, updateDoc } from "firebase/firestore";
import { categoriesCol, categoryDoc } from "@/lib/firebase/paths";

export async function saveCategory(bandId: string, name: string, categoryId: string | null) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Bitte gib einen Kategorienamen ein.");
  if (categoryId === null) {
    await addDoc(categoriesCol(bandId).withConverter(null), { name: trimmed });
  } else {
    await updateDoc(categoryDoc(bandId, categoryId).withConverter(null), { name: trimmed });
  }
}

export async function deleteCategory(bandId: string, categoryId: string) {
  await deleteDoc(categoryDoc(bandId, categoryId));
}
