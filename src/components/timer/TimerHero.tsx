"use client";

import { useMemo, useState } from "react";
import { Play, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ProjectPicker } from "./ProjectPicker";
import { CompanionPicker } from "./CompanionPicker";
import { useAuth } from "@/providers/AuthProvider";
import { useBand } from "@/providers/BandProvider";
import { useStartupTiming } from "@/hooks/useStartupTiming";
import { useProjects } from "@/hooks/useProjects";
import { useLastProject } from "@/hooks/useLastProject";
import { useRunningTimer } from "@/hooks/useRunningTimer";
import { cancelTimer, startTimer, stopTimer } from "@/lib/data/timeEntries";
import { timeEntryProjectName } from "@/lib/projectLabel";
import { sessionMateLabel } from "@/lib/sessionLabel";
import { formatClock, formatDuration, formatTimeOfDay } from "@/lib/time";
import { roleColorVar } from "@/lib/roleColors";
import { cn } from "@/lib/cn";

function focusDescription(input: HTMLInputElement | null) {
  if (input && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    input.focus({ preventScroll: true });
  }
}

/**
 * The one thing this app is about: start tracking after typing a description.
 *
 * Design contract, do not erode it. Idle state shows the last used project
 * already selected (including "Kein Projekt") and autofocuses the description on desktop.
 * Once access, projects and timer are ready, enter a description. Type, then Enter.
 */
export function TimerHero() {
  const { user } = useAuth();
  const { activeBandId, can, members } = useBand();
  const {
    projects,
    byId,
    loading: projectsLoading,
    error: projectsError,
  } = useProjects(activeBandId);
  const { lastProjectId, remember } = useLastProject(activeBandId);
  const {
    entry,
    elapsed,
    loading: timerLoading,
    error: timerError,
  } = useRunningTimer(activeBandId, user?.uid ?? null);
  useStartupTiming("projects", projectsLoading, activeBandId);
  useStartupTiming("timer", timerLoading, activeBandId);
  const { toastError, toast } = useToast();

  /** `undefined` = picker untouched; `null` = user picked "Kein Projekt". */
  const [chosenProjectId, setChosenProjectId] = useState<string | null | undefined>(undefined);
  const [description, setDescription] = useState("");
  const [companionIds, setCompanionIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const trackable = useMemo(() => projects.filter((p) => p.status !== "done"), [projects]);

  /**
   * Derived, not stored in an effect. Explicit picker choice (including none)
   * wins; else remembered project if still trackable; else remembered none;
   * else first trackable; else null. First visit with no memory still
   * preselects the first trackable project.
   */
  const isTrackable = (id: string | null | undefined): id is string =>
    typeof id === "string" && trackable.some((p) => p.id === id);

  const selectedProjectId: string | null = (() => {
    if (chosenProjectId !== undefined) {
      if (chosenProjectId === null) return null;
      if (isTrackable(chosenProjectId)) return chosenProjectId;
    }
    if (isTrackable(lastProjectId)) return lastProjectId;
    if (lastProjectId === null) return null;
    return trackable[0]?.id ?? null;
  })();

  const runningProject = entry?.projectId ? byId.get(entry.projectId) : undefined;
  const accent = runningProject ? roleColorVar(runningProject.color) : "var(--vt-accent)";
  const waiting = !activeBandId || projectsLoading || timerLoading;
  const canStart =
    !!activeBandId &&
    can.trackTime &&
    !waiting &&
    !timerError &&
    !projectsError &&
    !busy &&
    description.trim().length > 0;

  async function onStart() {
    if (!user || !activeBandId || !canStart) return;
    setBusy(true);
    try {
      const result = await startTimer(activeBandId, user.uid, {
        projectId: selectedProjectId,
        description,
        companionUserIds: companionIds,
      });
      remember(selectedProjectId);
      setDescription("");
      setCompanionIds([]);
      if (result.skippedUserIds.length > 0) {
        const names = result.skippedUserIds
          .map((id) => members.find((member) => member.id === id)?.displayName ?? "jemand")
          .join(", ");
        const verb =
          result.skippedUserIds.length === 1
            ? "trackt schon und wurde"
            : "tracken schon und wurden";
        toast(`${names} ${verb} nicht mitgenommen.`, "info");
      }
    } catch (err) {
      toastError(err, "Der Timer konnte nicht gestartet werden.");
    } finally {
      setBusy(false);
    }
  }

  async function onStop() {
    if (!activeBandId || !entry) return;
    setBusy(true);
    try {
      await stopTimer(activeBandId, entry);
      toast(`Gestoppt: ${formatDuration(Math.round(elapsed / 60000))} erfasst.`, "success");
    } catch (err) {
      toastError(err, "Der Timer konnte nicht gestoppt werden.");
    } finally {
      setBusy(false);
    }
  }

  async function onDiscard() {
    if (!activeBandId || !entry) return;
    setBusy(true);
    try {
      await cancelTimer(activeBandId, entry);
      toast("Eintrag verworfen.", "info");
    } catch (err) {
      toastError(err, "Der Eintrag konnte nicht verworfen werden.");
    } finally {
      setBusy(false);
    }
  }

  if (activeBandId && !can.trackTime) {
    return (
      <section className="border-border bg-surface rounded-lg border p-6">
        <p className="text-muted text-sm">
          Du bist als Betrachter in dieser Band und kannst keine Zeit erfassen. Ein Admin kann das
          ändern.
        </p>
      </section>
    );
  }

  const running = entry !== null;
  const mates = user && entry ? sessionMateLabel(entry.participantIds, members, user.uid) : null;

  return (
    <section
      id="timer"
      className={cn(
        "relative rounded-lg border p-6 transition-shadow duration-300 sm:p-7",
        // overflow-hidden clips the project listbox. Only the running tile needs
        // it, to crop the accent bar to the rounded corners.
        running ? "overflow-hidden border-transparent shadow-glow" : "border-border bg-surface",
      )}
      style={
        running
          ? {
              backgroundColor: `color-mix(in oklab, ${accent} 8%, var(--vt-surface))`,
              boxShadow: `0 0 0 1px color-mix(in oklab, ${accent} 45%, transparent), 0 14px 40px -12px color-mix(in oklab, ${accent} 40%, transparent)`,
            }
          : undefined
      }
    >
      {running ? (
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-0.5"
          style={{ backgroundColor: accent }}
        />
      ) : null}

      {running && entry ? (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase"
              style={{ color: accent }}
            >
              <span
                className="animate-live size-2 rounded-full"
                style={{ backgroundColor: accent }}
              />
              Läuft
            </span>
            <span className="text-muted text-xs">seit {formatTimeOfDay(entry.startTime)}</span>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="flex min-w-0 flex-col gap-1">
              <p
                className="tabular font-mono text-5xl leading-none font-semibold sm:text-6xl"
                style={{ color: accent }}
                aria-live="off"
              >
                {formatClock(elapsed)}
              </p>
              <p className="text-muted truncate text-sm">
                {entry.projectId && (projectsLoading || projectsError)
                  ? "Projekt"
                  : timeEntryProjectName(entry.projectId, runningProject)}
                {entry.description ? ` · ${entry.description}` : ""}
                {mates ? <span className="text-faint"> · {mates}</span> : null}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="lg"
                iconOnly
                onClick={() => void onDiscard()}
                disabled={busy}
                aria-label="Eintrag verwerfen"
                title="Verwerfen, ohne zu speichern"
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
              <Button variant="primary" size="lg" onClick={() => void onStop()} loading={busy}>
                <Square className="size-4 fill-current" aria-hidden />
                Stoppen
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-semibold">Woran arbeitest du?</h2>
            <p className="text-muted text-sm">Beschreiben, Start drücken. Projekt ist optional.</p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <ProjectPicker
              projects={trackable}
              value={selectedProjectId}
              onChange={setChosenProjectId}
              disabled={waiting || !!projectsError || !!timerError || busy}
              className="sm:w-64"
            />
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && canStart) void onStart();
              }}
              ref={focusDescription}
              enterKeyHint="go"
              required
              placeholder="Woran arbeitest du?"
              aria-label="Beschreibung"
              className="border-border bg-surface placeholder:text-faint hover:border-border-strong focus:border-accent focus:ring-accent/25 h-11 min-w-0 flex-1 rounded-md border px-3 text-base transition-colors focus:ring-2 focus:outline-none md:text-sm md:pointer-coarse:text-base"
            />
            <Button
              variant="primary"
              size="lg"
              onClick={() => void onStart()}
              loading={busy}
              disabled={!canStart}
              className="sm:px-8"
            >
              <Play className="size-4 fill-current" aria-hidden />
              Start
            </Button>
          </div>

          {timerError ? (
            <p role="alert" className="text-danger text-sm">
              Der Timerstatus konnte nicht geladen werden.
            </p>
          ) : projectsError ? (
            <p role="alert" className="text-danger text-sm">
              Die Projekte konnten nicht geladen werden.
            </p>
          ) : activeBandId && waiting ? (
            <p role="status" className="text-muted text-sm">
              Timer und Projekte werden geladen.
            </p>
          ) : null}

          {user && activeBandId ? (
            <CompanionPicker
              members={members}
              selfId={user.uid}
              value={companionIds}
              onChange={setCompanionIds}
            />
          ) : null}
        </div>
      )}
    </section>
  );
}
