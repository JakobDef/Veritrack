"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useBand } from "@/providers/BandProvider";

function OpenPushTarget() {
  const router = useRouter();
  const params = useSearchParams();
  const { activeBandId, bandIds, setActiveBandId } = useBand();
  const bandId = params.get("band");
  const taskId = params.get("task");
  const projectId = params.get("taskProject");
  const view = params.get("view");
  const hasAccess = bandId !== null && bandIds.includes(bandId);
  let destination = "/notifications";
  if (bandId && taskId) {
    destination = `/tasks?${new URLSearchParams({ band: bandId, task: taskId, taskProject: projectId ?? "" })}`;
  } else if (view === "timer") {
    destination = "/dashboard#timer";
  } else if (view === "project" && projectId) {
    destination = `/projects/${encodeURIComponent(projectId)}`;
  }

  useEffect(() => {
    if (!bandId || !hasAccess) return;
    if (bandId === activeBandId) router.replace(destination);
    else setActiveBandId(bandId);
  }, [activeBandId, bandId, destination, hasAccess, router, setActiveBandId]);

  return hasAccess ? (
    <p role="status" className="text-muted text-sm">
      Benachrichtigung wird geöffnet …
    </p>
  ) : (
    <div className="space-y-2">
      <p className="text-muted text-sm">
        Diese Benachrichtigung ist für dein Konto nicht verfügbar.
      </p>
      <Link href="/notifications" className="text-accent hover:underline">
        Zum Postfach
      </Link>
    </div>
  );
}

export default function PushOpenPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted text-sm">
          Benachrichtigung wird geöffnet …
        </p>
      }
    >
      <OpenPushTarget />
    </Suspense>
  );
}
