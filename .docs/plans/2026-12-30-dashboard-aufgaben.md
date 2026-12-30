---
status: done
created: 2026-12-30
updated: 2026-12-30
base: 7f209488fee827f7005f045c107eaa9d759c5c2a
goal: Das Dashboard zeigt vier aktuelle Zeiteinträge und kompakte, nach Frist geordnete Kacheln für persönliche und unbesetzte Aufgaben.
---

## Goal
Das Dashboard zeigt vier aktuelle Zeiteinträge und kompakte, nach Frist geordnete Kacheln für persönliche und unbesetzte Aufgaben.

## Inputs
AGENTS.md, .docs/rules/ einschließlich plan-execution und verification, aktuelle Learnings zu Push, Timer und Anhängen sowie Task-Transaktionen und Bandkalender. Wechsel vom offenen Plan Bandorganisation bestätigt.

## Affected files
- src/lib/personalDashboard.ts gruppiert offene Aufgaben und sortiert nach effektiver Frist.
- tests/unit/personalDashboard.test.ts sichert Fristgrenzen, Abdeckung und Zuweisungen.
- src/components/dashboard/DashboardTasks.tsx rendert kompakte, erweiterbare Kacheln aus einem gemeinsamen Kontext.
- src/app/(app)/dashboard/page.tsx ordnet Zeitverlauf, Team und Aufgaben an.
- src/hooks/useTimeEntries.ts beschreibt den Umfang der Dashboard-Abfrage.
- src/hooks/useTimeEntries.ts beschreibt die begrenzte Abfrage ohne feste Eintragszahl.

## Risks / Unknowns
Als bald gilt bis einschließlich heute plus sieben Wiener Kalendertage. Unbesetzt bedeutet ohne wirksame Zuweisung an aktive Schreibberechtigte. Ausstehende Antworten zählen als Zuweisung. Projektwarnungen behalten ihre bisherige Fristgrenze. Auch bei blockierten Aufgaben müssen Dringlichkeit und ausstehende Bestätigung erkennbar bleiben.

## Done criteria
Alle relevanten offenen Aufgaben sind über sichtbare Anzahlen und aufklappbare Listen erreichbar. Timer, Verlaufaktionen, Rückmeldungen, Verknüpfungen und Projektinformationen bleiben nutzbar. Keine Statusaktionen in den Dashboard-Zeilen.

## Milestones
### 1. Aufgaben und Zeitverlauf
Auf Desktop und Mobilgeräten bleiben alle Aufgaben erreichbar.
- [x] personalDashboard mit vollständigen Listen für überfällig bis +7, später inklusive ohne Frist, blockiert, Bestätigungen und unbesetzt bereitstellen. Effektive Frist vor Priorität und stabilem Schlüssel sortieren, ohne Termin zuletzt.
- [x] Tests für +7/+8, überfällig, ohne Termin, konkurrierende Priorität, fehlende wirksame Zuweisung und vollständige persönliche Zuordnung ergänzen.
- [x] Direkt unter den Statistiken vier aktuelle Einträge zeigen. Persönliche Aufgaben darunter, unbesetzte unter Gerade live in der rechten Spalte, mobil einspaltig.
- [x] Separate Kacheln mit Gesamtzahl, kompakter Vorschau und unabhängigem Mehr/Weniger für alle Einträge umsetzen. Fälliges zuerst, Blockiertes nachrangig. Bestätigungen und Zusatzinfos erreichbar halten. In Arbeit setzen und Fertig melden entfernen.
- [x] Typecheck, Lint, Build, Unit- und Rules-Tests der Reihe nach prüfen. Lange Listen, Leerzustände, Links und Aufklappen auf schmalen und breiten Ansichten prüfen und Ergebnis protokollieren.

## Log
- 2026-12-30 17:23 Vier Zeilen im Dashboard. Die Abfrage bleibt auf sechs Einträge begrenzt, damit das Bearbeitungsformular die bisherige Überschneidungsprüfung behält.
- 2026-12-30 17:23 Chrome mit lokalen Emulatoren bei 1366 und 360 px geprüft. Leerzustand, vier von sechs Zeiten, Vorschauen mit 26 Aufgaben, alle drei Mehr/Weniger-Schalter, keine Statusbuttons, keine horizontale Überbreite und Aufgabenlink erfolgreich.
- 2026-12-30 17:27 Typecheck, Lint, Produktionsbuild mit frischem Turbopack-Cache nach Portfehler, 159 Unit-Tests und 110 Rules-Tests erfolgreich. Review ohne wesentliche Befunde.

## Completion
Vier aktuelle Zeiten, persönliche Aufgabenkacheln und die Vorschau ohne Zuweisung sind umgesetzt und lokal geprüft.
