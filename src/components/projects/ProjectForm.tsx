"use client";

import { useState } from "react";
import { Avatar, AvatarStack } from "@/components/ui/Avatar";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { UNCATEGORIZED_COLOR } from "@/lib/categoryColors";
import { roleColorVar } from "@/lib/roleColors";
import { createProject, updateProject } from "@/lib/data/projects";
import { formatDateInput } from "@/lib/dates";
import {
  PROJECT_STATUS_LABELS,
  type Project,
  type ProjectStatus,
  type Category,
  type BandMember,
} from "@/types/models";

import { MAX_PROJECT_OWNERS, canLeadProject } from "@/lib/permissions";
import { combineLocalDateTime } from "@/lib/time";
import { projectOwnerIds, projectOwnerName } from "@/lib/projectOwner";

type Draft = {
  name: string;
  description: string;
  status: ProjectStatus;
  dueDate: string;
  categoryId: string;
  ownerIds: string[];
};

function draftFrom(project: Project | null, initialCategory: string | null): Draft {
  return {
    name: project?.name ?? "",
    description: project?.description ?? "",
    status: project?.status ?? "active",
    categoryId: (project ? project.categoryId : initialCategory) ?? "",
    ownerIds: project ? projectOwnerIds(project) : [],
    dueDate: project?.dueDate ? formatDateInput(project.dueDate) : "",
  };
}

export function ProjectForm({
  open,
  onClose,
  bandId,
  userId,
  project,
  initialCategory = null,
  categories,
  members,
  categoriesReady,
  membersReady,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  bandId: string;
  userId: string;
  /** Null means "create". */
  project: Project | null;
  initialCategory?: string | null;
  categories: Category[];
  members: BandMember[];
  categoriesReady: boolean;
  membersReady: boolean;
  onCreated?: (projectId: string) => void;
}) {
  const [initial, setInitial] = useState<Draft>(() => draftFrom(project, initialCategory));
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const { toast, toastError } = useToast();

  // Re-seed whenever the dialog opens for a different project, otherwise a
  // second edit would show the previous project's values. Done in the render
  // phase (React's "adjust state when props change") so the form never paints
  // one frame of stale data.
  const [seededFor, setSeededFor] = useState<string | null>(null);
  const seedKey = open ? (project?.id ?? "new") : null;
  if (seedKey !== seededFor) {
    setSeededFor(seedKey);
    if (seedKey) {
      const next = draftFrom(project, initialCategory);
      setInitial(next);
      setDraft(next);
    }
  }

  const isEdit = project !== null;
  const owners = members.filter(canLeadProject);
  const selected = draft.ownerIds.map((id) => ({
    id,
    name: membersReady ? projectOwnerName(id, members) : "Zuständigkeit nicht verfügbar",
    src: members.find((member) => member.id === id)?.photoURL,
  }));
  const oldOwners = selected.filter(({ id }) => !owners.some((owner) => owner.id === id));
  const options = [
    ...owners.map(({ id, displayName, photoURL }) => ({
      id,
      name: displayName || "Unbenanntes Mitglied",
      src: photoURL,
    })),
    ...oldOwners,
  ];
  const oldCategory =
    draft.categoryId && !categories.some((category) => category.id === draft.categoryId);

  const categoryChanged = draft.categoryId !== initial.categoryId;
  const ownerChanged = JSON.stringify(draft.ownerIds) !== JSON.stringify(initial.ownerIds);
  const invalidReferences =
    ((!isEdit || categoryChanged) &&
      draft.categoryId !== "" &&
      (!categoriesReady || !!oldCategory)) ||
    (ownerChanged && (!membersReady || oldOwners.some(({ id }) => !initial.ownerIds.includes(id))));

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (invalidReferences || !draft.name.trim()) return;
    setBusy(true);
    try {
      const payload = {
        name: draft.name,
        description: draft.description,
        status: draft.status,
        ...(!isEdit || categoryChanged ? { categoryId: draft.categoryId || null } : {}),
        ...(!isEdit || ownerChanged ? { ownerIds: draft.ownerIds } : {}),
        dueDate: draft.dueDate ? combineLocalDateTime(draft.dueDate, "12:00") : null,
      };
      if (isEdit) {
        await updateProject(bandId, project.id, payload);
        toast("Projekt aktualisiert.", "success");
      } else {
        const id = await createProject(bandId, userId, payload);
        toast(`"${draft.name.trim()}" angelegt.`, "success");
        onCreated?.(id);
      }
      onClose();
    } catch (err) {
      toastError(err, "Das Projekt konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEdit ? "Projekt bearbeiten" : "Neues Projekt"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button
            variant="primary"
            form="project-form"
            type="submit"
            loading={busy}
            disabled={invalidReferences || !draft.name.trim()}
          >
            {isEdit ? "Speichern" : "Projekt anlegen"}
          </Button>
        </>
      }
    >
      <form id="project-form" className="flex flex-col gap-4" onSubmit={onSubmit}>
        <Input
          label="Name"
          required
          autoFocus
          value={draft.name}
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          placeholder="Album-Aufnahme"
        />
        <Textarea
          label="Beschreibung"
          hint="Optional."
          value={draft.description}
          onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
          placeholder="Worum geht es in diesem Projekt?"
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Status"
            value={draft.status}
            onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value as ProjectStatus }))}
          >
            {Object.entries(PROJECT_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Input
            label="Fällig am"
            type="date"
            hint="Optional."
            value={draft.dueDate}
            onChange={(e) => setDraft((d) => ({ ...d, dueDate: e.target.value }))}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <Select
              label="Kategorie"
              className="min-w-0"
              value={draft.categoryId}
              onChange={(e) => setDraft((d) => ({ ...d, categoryId: e.target.value }))}
            >
              <option value="">Ohne Kategorie</option>
              {oldCategory ? (
                <option value={draft.categoryId} disabled>
                  {categoriesReady ? "Entfernte Kategorie" : "Kategorie nicht verfügbar"}
                </option>
              ) : null}
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
              <span
                aria-hidden
                className="size-2.5 rounded-full"
                style={{
                  backgroundColor: roleColorVar(
                    categories.find(({ id }) => id === draft.categoryId)?.color ??
                      UNCATEGORIZED_COLOR,
                  ),
                }}
              />
              {draft.categoryId && !categoriesReady
                ? "Farbe nicht verfügbar"
                : draft.categoryId && !oldCategory
                  ? "Farbe der Kategorie"
                  : "Ohne Kategorie · Grau"}
            </p>
          </div>
          <Field label="Projektleitung" className="min-w-0">
            <details className="group border-border bg-surface rounded-md border">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm md:min-h-10">
                {membersReady && selected.length ? (
                  <AvatarStack people={selected} size="xs" />
                ) : null}
                <span className="min-w-0 flex-1 truncate">
                  {selected.length
                    ? selected.map(({ name }) => name).join(", ")
                    : "Nicht zugewiesen"}
                </span>
                <ChevronDown className="size-4 shrink-0 group-open:rotate-180" aria-hidden />
              </summary>
              <div className="border-border max-h-52 overflow-y-auto border-t p-1">
                {!membersReady || !options.length ? (
                  <p className="text-muted p-2 text-xs">
                    {membersReady ? "Keine zuweisbaren Mitglieder." : "Mitglieder nicht verfügbar."}
                  </p>
                ) : (
                  options.map(({ id, name, src }) => {
                    const checked = draft.ownerIds.includes(id);
                    return (
                      <label
                        key={id}
                        className="hover:bg-surface-2 flex min-h-10 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!checked && selected.length >= MAX_PROJECT_OWNERS}
                          onChange={() =>
                            setDraft((d) => ({
                              ...d,
                              ownerIds: checked
                                ? d.ownerIds.filter((value) => value !== id)
                                : [...d.ownerIds, id],
                            }))
                          }
                        />
                        <span aria-hidden>
                          <Avatar name={name} src={src} size="xs" />
                        </span>
                        <span className="wrap-anywhere">{name}</span>
                      </label>
                    );
                  })
                )}
              </div>
              {selected.length >= MAX_PROJECT_OWNERS ? (
                <p className="text-muted p-2 text-xs">Maximal {MAX_PROJECT_OWNERS} Personen.</p>
              ) : null}
            </details>
          </Field>
        </div>

        {invalidReferences ? (
          <p role="status" className="text-muted text-sm">
            Die gewählte Zuordnung ist nicht mehr verfügbar. Wähle eine andere Option.
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
