# Veritrack-Aufgabendienst

Der Node-Dienst empfängt Firebase-ID-Tokens und verwendet einen bandbezogenen Firestore-Transaktionslock für Aufgabenmutationen. Er lässt sich separat vom Web-Frontend betreiben.

## Lokal

Starte die vorhandenen Firebase-Emulatoren mit Projekt `demo-veritrack` und das Next-Frontend auf Port 3000. Starte daneben `npm run dev:task-api`. Die Web-App spricht im Emulatormodus standardmäßig mit `http://localhost:8787`. Für einen anderen Origin oder Port die unten genannten Variablen setzen.

## Live-Firebase und Rollout

1. Stelle den Dienst mit dem Root-`package.json`, Lockfile und `backend/` auf einem Node-Host bereit. Installiere mit `npm ci --omit=dev` und starte mit `npm run start:task-api`.
2. Setze `GCLOUD_PROJECT` auf das Firebase-Projekt. Verwende Application Default Credentials mit Zugriff auf dessen Firestore. Stelle die Zugangsdaten ausschließlich serverseitig bereit. Auf Render kann die Dienstkonto-Datei als Secret File `firebase-service-account.json` hinterlegt und über `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/firebase-service-account.json` geladen werden.
3. Setze auf dem Host `TASK_API_HOST=0.0.0.0`. Unter `TASK_API_ORIGIN` trägst du die erlaubten Webadressen kommasepariert ohne abschließenden Schrägstrich ein, zum Beispiel `https://veritrack-50e44.web.app,http://localhost:3000`. Der Host stellt HTTPS bereit und setzt `PORT`, der lokal auf 8787 fällt.
4. Setze in der Web-App `NEXT_PUBLIC_TASK_API_URL` auf die HTTPS-Adresse des Dienstes. Mit `NEXT_PUBLIC_USE_EMULATOR=false` und `npm run dev` nutzt auch deine lokale Web-App Live-Firebase. Änderungen werden sofort für die Band sichtbar. Prüfe vor dem Rollout mit einer Wegwerf-Aufgabe den Schreibzugriff über die neue App.
5. Veröffentliche die aktualisierte Web-App und danach die passenden Firestore-Regeln. Alte Tabs müssen die aktualisierte Web-App laden. Für ein Rollback die kompatible Kombination aus Web-App und Rules wiederherstellen und den Aufgabendienst erreichbar lassen, bis aktualisierte Tabs neu geladen sind.

Gib bei jeder Bereitstellung die gewünschte Firebase-Projekt-ID explizit an.
