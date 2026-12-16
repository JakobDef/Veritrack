"use client";

import { useMemo } from "react";
import { orderBy, query } from "firebase/firestore";
import { categoriesCol } from "@/lib/firebase/paths";
import { useCollection } from "./useCollection";

export function useCategories(bandId: string | null) {
  const ref = useMemo(
    () => (bandId ? query(categoriesCol(bandId), orderBy("name")) : null),
    [bandId],
  );
  const { data: categories, ...state } = useCollection(ref);
  return { categories, ...state };
}
