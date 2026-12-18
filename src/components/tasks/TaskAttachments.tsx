"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import {
  deleteTaskAttachment,
  downloadTaskAttachment,
  listTaskAttachments,
  taskAttachmentsEnabled,
  uploadTaskAttachment,
  type TaskAttachment,
  type TaskAttachmentList,
} from "@/lib/data/taskAttachments";
import type { Task } from "@/types/models";

const MAX_FILE_BYTES = 50_000_000;
const ALLOWED_EXTENSIONS = ".pdf,.zip,.mp3,.wav,.flac,.m4a,.ogg,.jpg,.jpeg,.png,.webp,.mp4";

const byteFormat = new Intl.NumberFormat("de-AT", { maximumFractionDigits: 2 });

function formatBytes(bytes: number) {
  return bytes >= 1_000_000
    ? `${byteFormat.format(bytes / 1_000_000)} MB`
    : `${byteFormat.format(bytes / 1000)} KB`;
}

export function TaskAttachments({
  task,
  canEdit,
  focusOnOpen,
}: {
  task: Task;
  canEdit: boolean;
  focusOnOpen?: boolean;
}) {
  const { bandId, projectId, id } = task;
  const [list, setList] = useState<TaskAttachmentList | null>(null);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<File | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TaskAttachment | null>(null);
  const section = useRef<HTMLElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!taskAttachmentsEnabled) return;
    const controller = new AbortController();
    void listTaskAttachments({ bandId, projectId, id }, controller.signal).then(
      (next) => {
        if (controller.signal.aborted) return;
        setList(next);
        setLoadError(false);
      },
      () => {
        if (controller.signal.aborted) return;
        setList(null);
        setLoadError(true);
      },
    );
    return () => controller.abort();
  }, [bandId, projectId, id, revision]);

  useEffect(() => {
    if (!focusOnOpen) return;
    const frame = requestAnimationFrame(() => section.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [focusOnOpen]);

  function refresh() {
    setList(null);
    setLoadError(false);
    setRevision((value) => value + 1);
  }

  async function perform(label: string, action: () => Promise<void>) {
    setActionError("");
    setBusy(label);
    try {
      await action();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Die Aktion ist fehlgeschlagen.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label="Dateianhänge"
      className="border-border flex flex-col gap-2 rounded-md border p-3 text-sm"
    >
      <h3 className="font-medium">Dateianhänge</h3>
      {!taskAttachmentsEnabled ? (
        <p className="text-muted">
          Dateiuploads sind noch nicht eingerichtet. Materiallinks kannst du direkt in der Aufgabe
          teilen.
        </p>
      ) : loadError ? (
        <div>
          <p role="alert" className="text-danger">
            Die Anhänge konnten nicht geladen werden.
          </p>
          <Button type="button" size="sm" variant="secondary" onClick={refresh}>
            Erneut laden
          </Button>
        </div>
      ) : !list ? (
        <p role="status" className="text-muted">
          Anhänge werden geladen …
        </p>
      ) : (
        <>
          {list.attachments.length === 0 ? (
            <p className="text-muted">Keine Dateien angehängt.</p>
          ) : (
            <ul className="divide-border divide-y">
              {list.attachments.map((file) => (
                <li key={file.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="min-w-0 flex-1 break-all">
                    {file.name} <span className="text-muted">({formatBytes(file.size)})</span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy !== null}
                    onClick={() =>
                      void perform(file.id, async () => {
                        const { url } = await downloadTaskAttachment(task, file.id);
                        const download = document.createElement("a");
                        const target = new URL(url);
                        if (target.protocol !== "https:" && target.protocol !== "http:")
                          throw new Error("Ungültiger Download-Link.");
                        download.href = target.href;
                        download.rel = "noopener noreferrer";
                        download.download = file.name;
                        download.target = "_blank";
                        download.click();
                      })
                    }
                  >
                    Herunterladen
                  </Button>
                  {canEdit ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={() => {
                        setActionError("");
                        setPendingDelete(file);
                      }}
                    >
                      Löschen
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {canEdit ? (
            <div className="flex flex-col gap-2">
              <p className="text-muted">
                Für Anhänge verfügbar: {formatBytes(list.remainingBytes)}. Pro Datei sind bis zu 50
                MB möglich.
              </p>
              <label className="flex flex-col gap-1">
                Datei auswählen
                <input
                  ref={fileInput}
                  type="file"
                  accept={ALLOWED_EXTENSIONS}
                  className="max-w-full"
                  disabled={busy !== null || list.remainingBytes === 0}
                  onChange={(event) => {
                    setCandidate(event.target.files?.[0] ?? null);
                    setActionError("");
                  }}
                />
              </label>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="self-start"
                loading={busy === "upload"}
                disabled={
                  !candidate ||
                  busy !== null ||
                  candidate.size > Math.min(MAX_FILE_BYTES, list.remainingBytes)
                }
                onClick={() => {
                  if (!candidate) return;
                  void perform("upload", async () => {
                    await uploadTaskAttachment(task, candidate);
                    setCandidate(null);
                    if (fileInput.current) fileInput.current.value = "";
                    refresh();
                  });
                }}
              >
                Datei hochladen
              </Button>
              {list.remainingBytes === 0 ||
              (candidate && candidate.size > Math.min(MAX_FILE_BYTES, list.remainingBytes)) ? (
                <p className="text-muted">
                  Die Datei überschreitet das Limit oder das Restkontingent. Teile sie über{" "}
                  <a
                    className="underline"
                    href="https://www.swisstransfer.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    SwissTransfer
                  </a>{" "}
                  und füge den Link unter „Materiallinks“ hinzu.
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      )}
      {actionError ? (
        <p className="text-danger" role="alert">
          {actionError}
        </p>
      ) : null}
      {busy && busy !== "upload" ? (
        <p className="text-muted" role="status">
          Bitte warten …
        </p>
      ) : null}
      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        loading={busy === "delete"}
        title="Datei löschen?"
        description={actionError || pendingDelete?.name || ""}
        onConfirm={() => {
          if (!pendingDelete) return;
          void perform("delete", async () => {
            await deleteTaskAttachment(task, pendingDelete.id);
            setPendingDelete(null);
            refresh();
          });
        }}
      />
    </section>
  );
}
