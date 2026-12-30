import { describe, expect, it } from "vitest";
import {
  categoryColor,
  projectColor,
  randomCategoryColor,
  UNCATEGORIZED_COLOR,
} from "@/lib/categoryColors";
import { ROLE_COLOR_KEYS, type RoleColorKey } from "@/lib/roleColors";

describe("category colors", () => {
  it("uses a stable palette fallback for missing and invalid legacy colors", () => {
    const fallback = categoryColor("studio", undefined);
    expect(ROLE_COLOR_KEYS).toContain(fallback);
    expect(categoryColor("studio", "invalid")).toBe(fallback);
    expect(categoryColor("studio", "role-4")).toBe("role-4");
  });

  it("uses unused slots first, then reuses a palette color", () => {
    const categories = ROLE_COLOR_KEYS.map((color) => ({ id: color, name: color, color }));
    expect(randomCategoryColor(categories.slice(1))).toBe("role-1");
    expect(ROLE_COLOR_KEYS).toContain(randomCategoryColor(categories));
  });

  it("tracks category edits and moves without persisting a project color", () => {
    const colors = new Map<string, RoleColorKey>([
      ["tour", "role-2"],
      ["studio", "role-3"],
    ]);
    const projects = ["tour", "tour", "studio", null];
    const current = () => projects.map((id) => projectColor(id, colors));
    expect(current()).toEqual(["role-2", "role-2", "role-3", UNCATEGORIZED_COLOR]);
    colors.set("tour", "role-5");
    expect(current()).toEqual(["role-5", "role-5", "role-3", UNCATEGORIZED_COLOR]);
    projects[0] = "studio";
    colors.delete("tour");
    expect(current()).toEqual(["role-3", UNCATEGORIZED_COLOR, "role-3", UNCATEGORIZED_COLOR]);
  });
});
