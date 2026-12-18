"use client";

import { useState } from "react";
import Link from "next/link";
import { PushSettings } from "@/components/notifications/PushSettings";
import { Bell } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { SkeletonList } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useNotifications } from "@/hooks/useNotifications";
import { formatDateShort } from "@/lib/dates";
import { formatTimeOfDay } from "@/lib/time";

function ReminderSettings({
  days,
  save,
}: {
  days: number | null;
  save: (value: number | null) => Promise<void>;
}) {
  const [enabled, setEnabled] = useState(days !== null);
  const [draft, setDraft] = useState(String(days ?? 7));
  const [busy, setBusy] = useState(false);
  const { toast, toastError } = useToast();
  const valid =
    !enabled || (/^\d+$/.test(draft) && Number.isSafeInteger(Number(draft)) && Number(draft) <= 30);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!valid || busy) return;
        setBusy(true);
        try {
          await save(enabled ? Number(draft) : null);
          toast("Erinnerung gespeichert.", "success");
        } catch (error) {
          toastError(error, "Die Erinnerung konnte nicht gespeichert werden.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        An Fristen erinnern
      </label>
      {enabled ? (
        <Input
          label="Kalendertage vor der Frist"
          type="number"
          min={0}
          max={30}
          step={1}
          required
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      ) : null}
      <Button type="submit" className="self-start" loading={busy} disabled={!valid}>
        Einstellung speichern
      </Button>
    </form>
  );
}

export default function NotificationsPage() {
  const {
    items,
    loading,
    error,
    preferences,
    unreadCount,
    markRead,
    saveLeadDays,
    preferencesLoading,
    preferencesError,
  } = useNotifications();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const { toastError } = useToast();
  const visible = onlyUnread ? items.filter((item) => !item.read) : items;

  async function read(id: string) {
    try {
      await markRead(id);
    } catch (error) {
      toastError(error, "Die Benachrichtigung konnte nicht als gelesen markiert werden.");
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold">Benachrichtigungen</h1>
        {unreadCount > 0 ? <Badge tone="warning">{unreadCount} ungelesen</Badge> : null}
      </header>
      <Card>
        <CardBody>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={onlyUnread}
              onChange={(event) => setOnlyUnread(event.target.checked)}
            />
            Nur ungelesene anzeigen
          </label>
          {error ? (
            <p role="alert" className="text-danger text-sm">
              Die Benachrichtigungen konnten nicht geladen werden.
            </p>
          ) : loading ? (
            <SkeletonList rows={3} />
          ) : visible.length === 0 ? (
            <EmptyState
              compact
              icon={Bell}
              title={onlyUnread ? "Alles gelesen" : "Keine Benachrichtigungen"}
            />
          ) : (
            <ul className="divide-border divide-y">
              {visible.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col items-start gap-2 py-3 sm:flex-row sm:justify-between"
                >
                  <div className="min-w-0">
                    {item.href ? (
                      <Link
                        href={item.href}
                        className="text-accent font-medium break-words hover:underline"
                        onClick={() => {
                          if (!item.read) void read(item.id);
                        }}
                      >
                        {item.title}
                      </Link>
                    ) : (
                      <p className="font-medium break-words">{item.title}</p>
                    )}
                    {item.detail ? (
                      <p className="text-muted break-words text-sm">{item.detail}</p>
                    ) : null}
                    {item.createdAt ? (
                      <time className="text-faint text-xs" dateTime={item.createdAt.toISOString()}>
                        {formatDateShort(item.createdAt)} · {formatTimeOfDay(item.createdAt)}
                      </time>
                    ) : null}
                  </div>
                  {!item.read ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void read(item.id)}
                    >
                      Als gelesen markieren
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardBody className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Fristerinnerungen</h2>
          <p className="text-muted text-sm">Die Hinweise erscheinen hier im Postfach.</p>
          {preferencesError ? (
            <p role="alert" className="text-danger text-sm">
              Die Einstellungen konnten nicht geladen werden.
            </p>
          ) : preferencesLoading ? (
            <SkeletonList rows={1} />
          ) : (
            <ReminderSettings
              key={String(preferences.leadDays)}
              days={preferences.leadDays}
              save={saveLeadDays}
            />
          )}
        </CardBody>
      </Card>
      <Card>
        <CardBody className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Push auf diesem Gerät</h2>
          <PushSettings />
        </CardBody>
      </Card>
    </div>
  );
}
