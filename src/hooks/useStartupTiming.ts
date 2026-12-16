"use client";

import { useEffect } from "react";

/** Local Performance panel only. Never include a user or band identifier in the entry. */
export function useStartupTiming(
  phase: "auth" | "profile" | "band" | "membership" | "timer" | "projects",
  pending: boolean,
  scope?: string | null,
) {
  useEffect(() => {
    if (!pending) return;
    const start = performance.now();
    return () => {
      performance.measure(`veritrack:${phase}`, { start });
    };
  }, [phase, pending, scope]);
}
