"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { canManagePushDevice } from "@/lib/permissions";
import {
  deactivatePushDevice,
  enablePushDevice,
  inspectPushDevice,
  savePushKinds,
  supportsPush,
  webPushKey,
} from "@/lib/data/pushDevices";
import type { NoticeKind } from "@/lib/notifications";
import { useAuth } from "@/providers/AuthProvider";

const channels: { kind: NoticeKind; label: string }[] = [
  { kind: "task_assigned", label: "Neue Aufgabenzuweisungen" },
  { kind: "task_released", label: "Freigegebene Aufgaben" },
  { kind: "task_due", label: "Aufgabenfristen" },
  { kind: "project_due", label: "Projektfristen" },
  { kind: "session_started", label: "Gemeinsame Sessions" },
  { kind: "payout_recorded", label: "Erfasste Auszahlungen" },
];

function DeviceSettings({ uid }: { uid: string }) {
  const [active, setActive] = useState<boolean | null>(null);
  const [revision, retry] = useState(0);
  const [choices, setChoices] = useState(() => channels.map(({ kind }) => kind));
  const [availability, setAvailability] = useState<"unsupported" | "denied" | "ready">("ready");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    let current = true;
    async function check() {
      if (!supportsPush()) {
        setAvailability("unsupported");
        return;
      }
      setAvailability(Notification.permission === "denied" ? "denied" : "ready");
      try {
        const channelKinds = await inspectPushDevice(uid);
        if (!current) return;
        setActive(channelKinds !== null);
        if (channelKinds !== null) setChoices(channelKinds);
      } catch {
        if (current) setError("Der Gerätestatus konnte nicht geladen werden.");
      }
    }
    void check();
    return () => {
      current = false;
    };
  }, [uid, revision]);

  async function change(action: "enable" | "save" | "disable") {
    setError("");
    setFeedback("");
    setBusy(true);
    try {
      if (action === "disable") {
        await deactivatePushDevice(uid);
        setActive(false);
        setFeedback("Push ist auf diesem Gerät deaktiviert.");
      } else {
        if (action === "enable") await enablePushDevice(uid, choices);
        else await savePushKinds(uid, choices);
        setActive(true);
        setFeedback("Push-Einstellungen gespeichert.");
      }
    } catch (error) {
      if (Notification.permission === "denied") setAvailability("denied");
      setError(
        error instanceof Error
          ? error.message
          : "Die Push-Einstellung konnte nicht geändert werden.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      {availability !== "ready" ? (
        <p className="text-muted">
          {availability === "denied"
            ? "Push ist in den Browsereinstellungen blockiert."
            : "Dieser Browser unterstützt hier kein Push. Öffne Veritrack auf iPhone oder iPad über den Home-Bildschirm."}
        </p>
      ) : active === null ? (
        error ? (
          <Button
            type="button"
            className="self-start"
            variant="secondary"
            onClick={() => {
              setError("");
              retry((value) => value + 1);
            }}
          >
            Erneut versuchen
          </Button>
        ) : (
          <p role="status">Gerätestatus wird geprüft …</p>
        )
      ) : (
        <>
          <p className="text-muted">
            {active ? "Push ist auf diesem Gerät aktiv." : "Push ist auf diesem Gerät aus."}
          </p>
          <fieldset className="flex flex-col gap-1" disabled={busy}>
            <legend className="font-medium">Auf diesem Gerät erhalten</legend>
            {channels.map(({ kind, label }) => (
              <label key={kind} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={choices.includes(kind)}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setChoices((selected) =>
                      checked ? [...selected, kind] : selected.filter((item) => item !== kind),
                    );
                  }}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy}
              onClick={() => void change(active ? "save" : "enable")}
            >
              {active ? "Push-Einstellungen speichern" : "Push aktivieren"}
            </Button>
            {active ? (
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => void change("disable")}
              >
                Push auf diesem Gerät ausschalten
              </Button>
            ) : null}
          </div>
        </>
      )}
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      {feedback ? <p role="status">{feedback}</p> : null}
    </div>
  );
}

export function PushSettings() {
  const { user } = useAuth();
  if (!user || !canManagePushDevice(user.uid, user.uid)) return null;
  if (!webPushKey)
    return (
      <p className="text-muted text-sm">
        Push ist für diese Veritrack-Installation noch nicht verfügbar.
      </p>
    );
  return <DeviceSettings key={user.uid} uid={user.uid} />;
}
