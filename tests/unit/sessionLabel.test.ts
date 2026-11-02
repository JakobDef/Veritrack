import { describe, expect, it } from "vitest";
import { sessionMateLabel } from "@/lib/sessionLabel";

const members = [
  { id: "a", displayName: "Anna" },
  { id: "b", displayName: "Ben" },
];

describe("sessionMateLabel", () => {
  it("returns null when you are alone", () => {
    expect(sessionMateLabel(["a"], members, "a")).toBeNull();
    expect(sessionMateLabel([], members, "a")).toBeNull();
  });

  it("lists everyone except you", () => {
    expect(sessionMateLabel(["a", "b"], members, "a")).toBe("mit Ben");
    expect(sessionMateLabel(["a", "b"], members, "b")).toBe("mit Anna");
  });
});
