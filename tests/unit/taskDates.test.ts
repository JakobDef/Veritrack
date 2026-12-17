import { describe, expect, it } from "vitest";
import { formatTaskDueDate, taskDateFromDay, taskDayInBand, taskDueDay } from "@/lib/taskDates";

describe("task deadlines in the band calendar", () => {
  it.each([
    ["2026-03-29T21:59:59Z", "2026-03-29"],
    ["2026-03-29T22:00:00Z", "2026-03-30"],
    ["2026-10-25T22:59:59Z", "2026-10-25"],
    ["2026-10-25T23:00:00Z", "2026-10-26"],
  ])("converts %s to the current Vienna day", (instant, expected) => {
    expect(taskDayInBand(new Date(instant))).toBe(expected);
  });

  it("round-trips an entered date with a fixed timestamp and localized display", () => {
    const due = taskDateFromDay("2026-03-29")!;
    expect(due.toISOString()).toBe("2026-03-29T12:00:00.000Z");
    expect(taskDayInBand(due)).toBe("2026-03-29");
    expect(taskDueDay(due)).toBe("2026-03-29");
    expect(formatTaskDueDate(due)).toContain("29");
    expect(taskDateFromDay("2026-02-29")).toBeNull();
    expect(taskDateFromDay("2028-02-29")).not.toBeNull();
  });
});
