import {
  fallbackRoleColor,
  isRoleColorKey,
  ROLE_COLOR_KEYS,
  type RoleColorKey,
} from "@/lib/roleColors";
import type { Category } from "@/types/models";

export const UNCATEGORIZED_COLOR = "var(--vt-muted)";

export function categoryColor(id: string, value: unknown): RoleColorKey {
  return typeof value === "string" && isRoleColorKey(value) ? value : fallbackRoleColor(id);
}

export function randomCategoryColor(categories: Category[]): RoleColorKey {
  const used = new Set(categories.map(({ color }) => color));
  const available = ROLE_COLOR_KEYS.filter((key) => !used.has(key));
  const choices = available.length ? available : ROLE_COLOR_KEYS;
  return choices[Math.floor(Math.random() * choices.length)]!;
}

export function projectColor(categoryId: string | null, colors: ReadonlyMap<string, RoleColorKey>) {
  return (categoryId && colors.get(categoryId)) || UNCATEGORIZED_COLOR;
}
