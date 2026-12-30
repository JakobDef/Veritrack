"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useCategories } from "@/hooks/useCategories";
import { dependencyGroups } from "@/lib/dependencyGroups";
import { taskKey } from "@/lib/taskGraph";
import { TASK_STATUS_LABELS, type Task, type TaskReference } from "@/types/models";
import type { useTaskContext } from "./TaskContext";

export function DependencyPicker({
  bandId,
  context,
  projectId,
  task,
  value,
  onChange,
}: {
  bandId: string;
  context: ReturnType<typeof useTaskContext>;
  projectId: string | null;
  task: Task | null;
  value: TaskReference[];
  onChange: (next: TaskReference[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const { categories } = useCategories(open ? bandId : null);
  const { active, projects, loading, error } = context;
  const groups = useMemo(
    () =>
      open ? dependencyGroups(active, projects.projects, categories, projectId, task, search) : [],
    [open, active, projects.projects, categories, projectId, task, search],
  );
  const selected = new Set(value.map((ref) => taskKey(ref.projectId, ref.taskId)));
  const byKey = new Map(active.map((item) => [taskKey(item.projectId, item.id), item]));
  function remove(key: string) {
    onChange(value.filter((ref) => taskKey(ref.projectId, ref.taskId) !== key));
  }
  return (
    <section aria-label="Voraussetzungen" className="space-y-2">
      <h3 className="text-sm font-medium">
        Voraussetzungen{value.length ? ` (${value.length})` : ""}
      </h3>
      {value.map((ref) => {
        const key = taskKey(ref.projectId, ref.taskId);
        const item = byKey.get(key);
        return (
          <div
            key={key}
            className="bg-surface-2 flex items-center justify-between gap-2 rounded-md py-1 pr-1 pl-3 text-sm"
          >
            <span className="min-w-0 wrap-anywhere">
              {item?.title ?? (loading ? "Wird geladen…" : "Nicht verfügbare Aufgabe")}
              {item ? (
                <span className="text-muted block text-xs">
                  {item.projectId === null
                    ? "Ohne Projekt"
                    : projects.byId.get(item.projectId)?.name}
                </span>
              ) : null}
            </span>
            <Button
              iconOnly
              size="sm"
              variant="ghost"
              aria-label={`${item?.title ?? "Voraussetzung"} entfernen`}
              onClick={() => remove(key)}
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        );
      })}
      <Button
        className="w-full"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setSearch("");
        }}
      >
        {open ? (
          "Auswahl schließen"
        ) : (
          <>
            <Plus className="size-4" aria-hidden /> Voraussetzung hinzufügen
          </>
        )}
      </Button>
      {open ? (
        <div className="border-border rounded-md border">
          <div className="p-2">
            <Input
              type="search"
              autoFocus
              aria-label="Voraussetzungen suchen"
              placeholder="Aufgabe, Projekt oder Kategorie"
              value={search}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          {error ? (
            <p role="alert" className="text-danger p-3 text-sm">
              Aufgaben konnten nicht geladen werden.
            </p>
          ) : loading ? (
            <p role="status" className="text-muted p-3 text-sm">
              Aufgaben werden geladen…
            </p>
          ) : !groups.length ? (
            <p role="status" className="text-muted p-3 text-sm">
              {search.trim() ? "Keine Treffer." : "Keine weiteren Aufgaben vorhanden."}
            </p>
          ) : (
            <div key={search.trim()} className="max-h-64 overflow-y-auto overscroll-contain">
              {groups.map(({ id, name, category, items }) => (
                <details
                  key={JSON.stringify(id)}
                  open={!!search.trim()}
                  className="group border-border border-t"
                >
                  <summary className="hover:bg-surface-2 flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
                    <ChevronDown
                      className="text-muted size-4 shrink-0 -rotate-90 group-open:rotate-0"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 wrap-anywhere font-medium">
                      {name}
                      {category ? (
                        <span className="text-muted block text-xs font-normal">{category}</span>
                      ) : null}
                    </span>
                    <span className="text-muted text-xs">{items.length}</span>
                  </summary>
                  {items.map((item) => {
                    const key = taskKey(id, item.id);
                    return (
                      <label
                        key={key}
                        className="hover:bg-surface-2 flex cursor-pointer items-center gap-2 py-2 pr-3 pl-5 text-sm"
                      >
                        <input
                          type="checkbox"
                          className="accent-accent size-4 shrink-0"
                          checked={selected.has(key)}
                          onChange={(event) =>
                            event.target.checked
                              ? onChange([...value, { projectId: id, taskId: item.id }])
                              : remove(key)
                          }
                        />
                        <span className="min-w-0 flex-1 wrap-anywhere">{item.title}</span>
                        <span className="text-muted text-xs">
                          {TASK_STATUS_LABELS[item.status]}
                        </span>
                      </label>
                    );
                  })}
                </details>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
