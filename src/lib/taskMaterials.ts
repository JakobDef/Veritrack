export const MAX_TASK_MATERIAL_LINKS = 8;
const MAX_URL_LENGTH = 2048;

export function taskMaterialUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!/^https?:\/\/[^\s]+$/i.test(trimmed) || trimmed.length > MAX_URL_LENGTH) return null;
  try {
    const url = new URL(trimmed);
    if (!url.hostname || url.username || url.password) return null;
    return url.href.length <= MAX_URL_LENGTH ? url.href : null;
  } catch {
    return null;
  }
}

export function materialLinks(task: { materialLinks?: string[]; description: string }): string[] {
  const descriptionLinks = task.description.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
  const legacy = descriptionLinks.map((url) => url.replace(/[.,;!?]+$/, ""));
  const safe = [...(task.materialLinks ?? []), ...legacy].map(taskMaterialUrl);
  return [...new Set(safe.filter((url): url is string => url !== null))];
}

export function normalizeMaterialLinks(values: string[]): string[] {
  const links = values.map(taskMaterialUrl);
  if (links.some((link) => link === null)) {
    throw new Error("Gib vollständige Links mit https:// oder http:// ein.");
  }
  const unique = [...new Set(links.filter((link): link is string => link !== null))];
  if (unique.length > MAX_TASK_MATERIAL_LINKS) {
    throw new Error(`Pro Aufgabe sind bis zu ${MAX_TASK_MATERIAL_LINKS} Materiallinks möglich.`);
  }
  return unique;
}
