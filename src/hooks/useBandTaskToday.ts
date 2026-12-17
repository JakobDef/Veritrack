"use client";

import { useEffect, useState } from "react";
import { taskDayInBand } from "@/lib/taskDates";

export function useBandTaskToday() {
  const [day, setDay] = useState(() => taskDayInBand(new Date()));
  useEffect(() => {
    const update = () => setDay(taskDayInBand(new Date()));
    const interval = window.setInterval(update, 30_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return day;
}
