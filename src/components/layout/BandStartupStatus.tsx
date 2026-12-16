"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useBand } from "@/providers/BandProvider";

const stageLabels = {
  auth: "Anmeldung wird geprüft.",
  profile: "Dein Profil wird geladen.",
  band: "Deine Band wird geladen.",
  membership: "Deine Mitgliedschaft wird geprüft.",
};

export function BandStartupStatus() {
  const { startupStage, startupError, retryStartup } = useBand();
  if (!startupStage && !startupError) return null;
  return (
    <StartupMessage
      key={startupStage ?? "error"}
      error={startupError}
      stage={startupStage}
      retry={retryStartup}
    />
  );
}

function StartupMessage({
  error,
  stage,
  retry,
}: {
  error: string | null;
  stage: keyof typeof stageLabels | null;
  retry: () => void;
}) {
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (error) return;
    const timeout = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timeout);
  }, [error, attempt]);

  if (error || slow) {
    return (
      <div className="border-border bg-surface flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
        <p role="alert" className="text-danger text-sm">
          {error ??
            (stage &&
              stageLabels[stage] + " Das dauert länger als üblich. Bitte prüfe deine Verbindung.")}
        </p>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setSlow(false);
            setAttempt(attempt + 1);
            retry();
          }}
        >
          Erneut versuchen
        </Button>
      </div>
    );
  }
  return stage ? (
    <p role="status" className="text-muted text-sm">
      {stageLabels[stage]}
    </p>
  ) : null;
}
