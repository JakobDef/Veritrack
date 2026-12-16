"use client";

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
            <span className="min-w-0 flex-1 wrap-anywhere text-sm">{category.name}</span>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setRemoving(null);
                setEditing(category);
                setName(category.name);
              }}
            >
              Umbenennen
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
              void mutate(() => saveCategory(bandId, name, editing?.id ?? null));
          }}
        >
          <div className="min-w-36 flex-1">
            <Input
              label={editing ? "Kategorie umbenennen" : "Neue Kategorie"}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          {editing ? (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setEditing(null);
                setName("");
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
