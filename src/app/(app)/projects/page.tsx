"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronRight, FolderKanban, Plus } from "lucide-react";
import { useCategories } from "@/hooks/useCategories";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { Input } from "@/components/ui/Input";
import { CategoryManager } from "@/components/projects/CategoryManager";
import { projectOwnerName } from "@/lib/projectOwner";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { ProjectCard } from "@/components/projects/ProjectCard";
import { ProjectForm } from "@/components/projects/ProjectForm";
import { useAuth } from "@/providers/AuthProvider";
import { useBand } from "@/providers/BandProvider";
import { useProjects } from "@/hooks/useProjects";
import { useTimeEntries } from "@/hooks/useTimeEntries";
import { PROJECT_STATUS_LABELS, type Project, type ProjectStatus } from "@/types/models";
import { cn } from "@/lib/cn";

type Filter = "all" | ProjectStatus;

function ProjectGroup({
  title,
  projects,
  collapseKey,
  searching,
  minutesByProject,
  ownerName,
  nowMs,
}: {
  title: string;
  projects: Project[];
  collapseKey: string | null;
  searching: boolean;
  minutesByProject: Map<string, number>;
  ownerName: (ownerId: string | null) => string;
  nowMs: number;
}) {
  const [stored, setStored] = useLocalStorage(collapseKey);
  const expanded = searching || stored !== "closed";

  return (
    <section className="flex flex-col gap-3">
      <h2 className="wrap-anywhere text-lg font-semibold">
        {searching ? (
          <span>
            {title} ({projects.length})
          </span>
        ) : (
          <button
            type="button"
            aria-expanded={expanded}
            className="flex min-h-11 items-center gap-2 text-left"
            onClick={() => setStored(expanded ? "closed" : null)}
          >
            <ChevronRight className={cn("size-4 shrink-0", expanded && "rotate-90")} aria-hidden />
            {title} ({projects.length})
          </button>
        )}
      </h2>
      {expanded ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              ownerName={ownerName(project.ownerId)}
              trackedMinutes={minutesByProject.get(project.id) ?? 0}
              nowMs={nowMs}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function ProjectsView() {
  const { user } = useAuth();
  const { activeBandId, can, members, membersLoading, membersError } = useBand();
  const { projects, loading, error } = useProjects(activeBandId);
  const {
    categories,
    loading: categoriesLoading,
    error: categoriesError,
  } = useCategories(activeBandId);
  const { entries } = useTimeEntries({ bandId: activeBandId });
  const searchParams = useSearchParams();

  const [search, setSearch] = useState("");
  const [mine, setMine] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [formOpen, setFormOpen] = useState(searchParams.get("new") === "1");
  const [nowMs] = useState(() => Date.now());

  // Total tracked minutes per project, from the band's entries.
  const minutesByProject = useMemo(() => {
    const totals = new Map<string, number>();
    for (const entry of entries) {
      if (entry.projectId == null) continue;
      totals.set(entry.projectId, (totals.get(entry.projectId) ?? 0) + (entry.duration ?? 0));
    }
    return totals;
  }, [entries]);

  const query = search.trim().toLocaleLowerCase("de");
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const ownerName = (id: string | null) => {
    if (id && membersLoading) return "Wird geladen";
    if (id && membersError) return "Nicht verfügbar";
    return projectOwnerName(id, members);
  };
  const matching = projects.filter(
    (project) =>
      (!mine || project.ownerId === user?.uid) &&
      (!query ||
        [
          project.name,
          project.description,
          categoryNames.get(project.categoryId ?? "") ?? (categoriesError ? "" : "Ohne Kategorie"),
          ownerName(project.ownerId),
        ].some((value) => value.toLocaleLowerCase("de").includes(query))),
  );
  const visible = matching.filter((project) => filter === "all" || project.status === filter);
  const grouped = new Map<string | null, Project[]>();
  for (const project of visible) {
    const id =
      project.categoryId && categoryNames.has(project.categoryId) ? project.categoryId : null;
    const group = grouped.get(id) ?? [];
    group.push(project);
    grouped.set(id, group);
  }

  const filters: [Filter, string][] = [
    ["all", "Alle"],
    ["active", PROJECT_STATUS_LABELS.active],
    ["paused", PROJECT_STATUS_LABELS.paused],
    ["done", PROJECT_STATUS_LABELS.done],
  ];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Projekte</h1>
          <p className="text-muted text-sm">
            Alles, worauf ihr Zeit bucht: Alben, Touren, Proben, Booking.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can.editProject ? (
            <Button
              variant="secondary"
              disabled={categoriesLoading || !!categoriesError}
              onClick={() => setCategoryOpen(true)}
            >
              Kategorien verwalten
            </Button>
          ) : null}
          {can.createProject ? (
            <Button variant="primary" onClick={() => setFormOpen(true)}>
              <Plus className="size-4" aria-hidden />
              Neues Projekt
            </Button>
          ) : null}
        </div>
      </header>

      {projects.length > 0 ? (
        <div className="flex flex-wrap items-end gap-3">
          <Input
            label="Projekte suchen"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={mine}
              onChange={(event) => setMine(event.target.checked)}
            />
            Meine Projekte
          </label>
        </div>
      ) : null}

      {projects.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {filters.map(([value, label]) => {
            const count =
              value === "all" ? matching.length : matching.filter((p) => p.status === value).length;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={cn(
                  "rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors",
                  filter === value
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border text-muted hover:text-text hover:border-border-strong",
                )}
              >
                {label}
                <span className="ml-1.5 opacity-60">{count}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {categoriesError ? (
        <p role="alert" className="text-danger text-sm">
          Kategorien konnten nicht geladen werden.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-danger text-sm">
          Projekte konnten nicht geladen werden.
        </p>
      ) : loading || categoriesLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="Noch keine Projekte"
          description={
            can.createProject
              ? "Lege das erste an. Danach reicht auf dem Dashboard ein Klick, um Zeit darauf zu tracken."
              : "Sobald ein Projekt angelegt wird, taucht es hier auf."
          }
          action={
            can.createProject ? (
              <Button variant="primary" onClick={() => setFormOpen(true)}>
                <Plus className="size-4" aria-hidden />
                Projekt anlegen
              </Button>
            ) : undefined
          }
        />
      ) : visible.length === 0 ? (
        <EmptyState
          compact
          icon={FolderKanban}
          title="Keine passenden Projekte"
          description="Passe die Suche oder die Filter an."
        />
      ) : (
        [
          ...categories,
          { id: null, name: categoriesError ? "Kategorien nicht verfügbar" : "Ohne Kategorie" },
        ].map(({ id, name }) => {
          const group = grouped.get(id);
          return group ? (
            <ProjectGroup
              key={id ?? ""}
              title={name}
              projects={group}
              collapseKey={
                user && activeBandId
                  ? `veritrack:projects:group:${user.uid}:${activeBandId}:${id ?? ""}`
                  : null
              }
              searching={!!query}
              minutesByProject={minutesByProject}
              ownerName={ownerName}
              nowMs={nowMs}
            />
          ) : null;
        })
      )}

      {activeBandId && categoryOpen && can.editProject ? (
        <CategoryManager
          key={activeBandId}
          bandId={activeBandId}
          categories={categories}
          onClose={() => setCategoryOpen(false)}
        />
      ) : null}

      {activeBandId && user && can.createProject ? (
        <ProjectForm
          open={formOpen}
          onClose={() => setFormOpen(false)}
          bandId={activeBandId}
          userId={user.uid}
          project={null}
          members={members}
          categoriesReady={!categoriesLoading && !categoriesError}
          membersReady={!membersLoading && !membersError}
          categories={categories}
        />
      ) : null}
    </div>
  );
}

export default function ProjectsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ProjectsView />
    </Suspense>
  );
}
