"use client";

import { useState } from "react";
import { Smartphone } from "lucide-react";

export function InstallHelp() {
  const [appleMobile, setAppleMobile] = useState(false);

  function detectPlatform() {
    const { userAgent, maxTouchPoints } = navigator;
    setAppleMobile(
      /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1),
    );
  }

  return (
    <details
      className="install-help border-border rounded-md border px-3"
      onToggle={detectPlatform}
    >
      <summary className="text-text flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <Smartphone className="size-4 shrink-0" aria-hidden />
        App installieren
      </summary>
      <p className="text-muted pb-3 text-sm">
        {appleMobile
          ? "Öffne Veritrack in Safari. Tippe auf „Teilen“ und dann auf „Zum Home-Bildschirm“."
          : "Öffne das Browsermenü. Wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“."}
      </p>
    </details>
  );
}
