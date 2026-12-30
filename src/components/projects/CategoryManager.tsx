"use client";

import { Check } from "lucide-react";
import {
  ROLE_COLOR_KEYS,
  ROLE_COLOR_LABELS,
  roleColorVar,
  type RoleColorKey,
} from "@/lib/roleColors";
import { randomCategoryColor } from "@/lib/categoryColors";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { deleteCategory, saveCategory } from "@/lib/data/categories";
import type { Category } from "@/types/models";

export function CategoryManager({
  bandId,
  categories,
  onClose,
}: {
  bandId: string;
  categories: Category[];
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<Category | null>(null);
  const [removing, setRemoving] = useState<Category | null>(null);
  const [color, setColor] = useState<RoleColorKey | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const { toastError } = useToast();

  async function mutate(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      setEditing(null);
      setRemoving(null);
      setName("");
      setColor(null);
    } catch (error) {
      toastError(error, "Die Kategorie konnte nicht geändert werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Kategorien verwalten">
      <div className="flex flex-col gap-4">
        {categories.map((category) => (
          <div key={category.id} className="flex flex-wrap items-center gap-2">
            <span
              className="size-3 rounded-full shrink-0"
              style={{ backgroundColor: roleColorVar(category.color) }}
              aria-label={ROLE_COLOR_LABELS[category.color]}
              role="img"
            />
            <span className="min-w-0 flex-1 wrap-anywhere text-sm">{category.name}</span>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setRemoving(null);
                setEditing(category);
                setColor(category.color);
                setName(category.name);
              }}
            >
              Bearbeiten
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setRemoving(category)}>
              Entfernen
            </Button>
          </div>
        ))}
        {removing ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="w-full wrap-anywhere text-sm">
              „{removing.name}“ entfernen? Die Projekte bleiben unter „Ohne Kategorie“ sichtbar.
            </p>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setRemoving(null)}>
              Abbrechen
            </Button>
            <Button
              size="sm"
              variant="danger"
              loading={busy}
              onClick={() => void mutate(() => deleteCategory(bandId, removing.id))}
            >
              Kategorie entfernen
            </Button>
          </div>
        ) : null}
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy && name.trim())
              void mutate(() =>
                saveCategory(
                  bandId,
                  name,
                  editing?.id ?? null,
                  color ?? randomCategoryColor(categories),
                ),
              );
          }}
        >
          <div className="min-w-36 flex-1">
            <Input
              label={editing ? "Kategorie bearbeiten" : "Neue Kategorie"}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <fieldset className="w-full pb-2" disabled={busy}>
            <legend className="mb-2 text-sm font-medium">Kategoriefarbe</legend>
            <div className="flex flex-wrap gap-3 p-1">
              {!editing ? (
                <Button
                  size="sm"
                  aria-pressed={color === null}
                  variant={color === null ? "subtle" : "secondary"}
                  onClick={() => setColor(null)}
                >
                  Zufällig
                </Button>
              ) : null}
              {ROLE_COLOR_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-label={ROLE_COLOR_LABELS[key]}
                  title={ROLE_COLOR_LABELS[key]}
                  aria-pressed={color === key}
                  onClick={() => setColor(key)}
                  className="grid size-8 place-items-center rounded-full"
                  style={{
                    backgroundColor: roleColorVar(key),
                    boxShadow:
                      color === key
                        ? `0 0 0 2px var(--vt-surface), 0 0 0 4px ${roleColorVar(key)}`
                        : undefined,
                  }}
                >
                  {color === key ? <Check className="size-4 text-accent-fg" aria-hidden /> : null}
                </button>
              ))}
            </div>
          </fieldset>
          {editing ? (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setEditing(null);
                setName("");
                setColor(null);
              }}
            >
              Abbrechen
            </Button>
          ) : null}
          <Button type="submit" loading={busy} disabled={!name.trim()}>
            {editing ? "Speichern" : "Anlegen"}
          </Button>
        </form>
      </div>
    </Dialog>
  );
}
