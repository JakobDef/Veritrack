# Veritrack

Zeiterfassung für Bands. Mitglieder und Rollen verwalten, Zeit auf Projekte tracken, Aufgaben organisieren, und im Timetable und in den Statistiken sehen, wohin die Zeit geflossen ist.

Der Kern ist der Timer auf dem Dashboard: Projekt ist vorausgewählt, ein Klick startet. Er läuft über Tab-Wechsel und Reloads hinweg weiter und ist für die ganze Band live sichtbar.

## Voraussetzungen

- **Node.js 22** oder neuer
- **npm** (kein pnpm nötig)
- **Java 11+** auf dem PATH, für den Firestore-Emulator
- **firebase-tools**: `npm install -g firebase-tools`

## Loslegen

```bash
npm install
npm run dev:all
```

Der lokale Start umfasst die App, den Aufgabendienst und die Firebase-Emulatoren.

| Dienst | Adresse |
|--------|---------|
| App | http://localhost:3000 |
| Aufgabendienst | http://localhost:8787 |
| Emulator-UI | http://127.0.0.1:4000 |
| Auth-Emulator | 127.0.0.1:9099 |
| Firestore-Emulator | 127.0.0.1:8080 |

Es werden **keine echten Firebase-Zugangsdaten gebraucht.** Die mitgelieferte `.env.local` zeigt auf die lokalen Emulatoren. Registriere dich einfach mit einer beliebigen E-Mail und einem Passwort, die Daten bleiben auf deinem Rechner.

> Der Emulator startet leer. Lege nach der Registrierung eine Band und darin ein Projekt an, dann läuft der Timer.

## Skripte

| Befehl | Zweck |
|--------|-------|
| `npm run dev:all` | Emulatoren, Aufgabendienst und Web-App |
| `npm run dev` | Nur der Dev-Server |
| `npm run emu` | Nur die Emulatoren |
| `npm run build` | Produktions-Build |
| `npm run typecheck` | TypeScript prüfen |
| `npm run lint` | ESLint |
| `npm test` | Unit-Tests |
| `npm run test:rules` | Firestore-Security-Rules gegen den Emulator |
| `npm run format` | Prettier |

`npm run typecheck` braucht einen vorherigen `npm run build`: Next.js 16 erzeugt die globalen Routen-Typen erst dabei.

## Auf ein echtes Firebase-Projekt umstellen

1. Projekt in der [Firebase Console](https://console.firebase.google.com/) anlegen und eine Web-App hinzufügen.
2. Die sechs Werte aus der App-Konfiguration in `.env.local` eintragen (siehe `.env.example`).
3. `NEXT_PUBLIC_USE_EMULATOR=false` setzen.
4. Unter Authentication → Sign-in method **Google** und **E-Mail/Passwort** aktivieren.
5. Den Aufgabendienst im Zielprojekt einrichten und seine HTTPS-Adresse beim Build der Web-App als `NEXT_PUBLIC_TASK_API_URL` setzen. Zuerst Bandzugriff, Zuweisung und Abschluss in Staging testen. Die neuen Regeln sperren direkte Aufgabenänderungen auch für ältere App-Versionen. Siehe [Betrieb des Aufgabendienstes](backend/README.md).
6. Die zum neuen Client gehörenden Regeln und Indizes veröffentlichen.

   ```bash
   firebase use <projekt-id>
   firebase deploy --only firestore
   ```

Firebase Hosting nutzt die Framework-Integration in `firebase.json`. Der Aufgabendienst läuft separat. Der Firestore-Emulator erzwingt keine zusammengesetzten Indizes. Prüfe deshalb die Aufgabenliste auch im Staging-Projekt.

## Gemeinsame Aufgaben

Unter **Aufgaben** kannst du Aufgaben für die ganze Band oder für ein Projekt anlegen und nach Projekt oder eigener Zuweisung filtern. Die Beschreibung enthält die Nachricht und bei Bedarf einen Materiallink. Wer eine Anfrage erhält, kann sie annehmen oder mit einem Grund ablehnen. Bei einer gemeinsamen Aufgabe genügt ein Abschluss für alle.

Voraussetzungen können aus anderen Projekten derselben Band stammen. Eine blockierte Aufgabe lässt sich beginnen. Für den Abschluss müssen ihre offenen Voraussetzungen erledigt sein. Die höchste Priorität und die früheste Frist offener Folgeaufgaben zeigen, welche Arbeit zuerst gebraucht wird.

## Rollen und Berechtigungen

Zwei getrennte Konzepte, die absichtlich nichts miteinander zu tun haben:

- **Rolle** (Gitarre, Gesang, Management): rein informativ, gibt Farbe im Timetable und im Profil.
- **Berechtigung**: steuert die Rechte.
  - **Admin** verwaltet Band und Mitglieder, darf Projekte löschen und unbezahlte Zeiteinträge korrigieren.
  - **Mitglied** erfasst eigene Zeit, verwaltet Kategorien und kann wie ein Admin Projekte und Aufgaben anlegen, bearbeiten und zuweisen. Die Projektzuständigkeit dient der Übersicht.
  - **Betrachter** liest nur.

Firestore-Regeln schützen die Banddaten. Der Aufgabendienst prüft bei jedem Schreibvorgang die Firebase-Anmeldung, die aktuelle Bandrolle und die betroffenen Aufgaben. `src/lib/permissions.ts` steuert die dazugehörigen Bedienelemente.

## Beitreten

Jede Band hat einen achtstelligen Einladungscode. Wer ihn hat, tritt als Mitglied bei und wählt beim Onboarding seine Rolle. Ein Admin kann den Code erneuern, wodurch alle vorher verschickten Links sofort ungültig werden.

## Tests

```bash
npm test          # Zeit-, Datums-, Statistik- und Berechtigungslogik
npm run test:rules  # Security Rules gegen den Firestore-Emulator
```

Die Rules-Tests starten den Emulator selbst. Läuft parallel schon `npm run dev:all`, ist Port 8080 belegt: vorher stoppen.
