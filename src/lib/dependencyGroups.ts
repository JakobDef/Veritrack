import { taskKey } from "@/lib/taskGraph";
import type { Category, Project, Task } from "@/types/models";

export function dependencyGroups(
  tasks: Task[],
  projects: Project[],
  categories: Pick<Category, "id" | "name">[],
  currentProjectId: string | null,
  editing: Task | null,
  search: string,
) {
  const groups = new Map<string | null, Task[]>();
  const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));
  const words = search.toLocaleLowerCase("de").trim().split(/\s+/);
  const ownKey = editing && taskKey(editing.projectId, editing.id);
  for (const task of tasks) {
    if (taskKey(task.projectId, task.id) === ownKey) continue;
    const group = groups.get(task.projectId) ?? [];
    group.push(task);
    groups.set(task.projectId, group);
  }

  return [...projects, null]
    .flatMap((project) => {
      const id = project?.id ?? null;
      const name = project?.name ?? "Ohne Projekt";
      const category = project?.categoryId ? categoryNames.get(project.categoryId) : undefined;
      const items = (groups.get(id) ?? []).filter((task) => {
        const text = [category, name, task.title].join(" ").toLocaleLowerCase("de");
        return words.every((word) => text.includes(word));
      });
      if (!items.length) return [];
      items.sort(
        (a, b) =>
          Number(a.status === "done") - Number(b.status === "done") ||
          a.title.localeCompare(b.title, "de", { numeric: true }),
      );
      return [{ id, name, category, items }];
    })
    .sort((a, b) => Number(b.id === currentProjectId) - Number(a.id === currentProjectId));
}
