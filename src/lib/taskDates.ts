/** Calendar used for task deadlines. Existing time-entry day buckets stay viewer-local. */
export const TASK_TIME_ZONE = "Europe/Vienna";

const bandCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: TASK_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const displayCalendar = new Intl.DateTimeFormat("de-AT", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});

/** Today's calendar date in the band's time zone, independent of the device. */
export function taskDayInBand(instant: Date): string {
  const values = Object.fromEntries(
    bandCalendar.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

/** Firestore stores a calendar day as noon UTC for compatibility with old timestamps. */
export function taskDateFromDay(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && taskDueDay(date) === day ? date : null;
}

export function taskDueDay(dueDate: Date): string {
  return dueDate.toISOString().slice(0, 10);
}

export function formatTaskDueDate(dueDate: Date): string {
  return displayCalendar.format(dueDate);
}
