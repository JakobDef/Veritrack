---
status: done
created: 2026-12-30
updated: 2026-12-30
base: f41f946f0b2c8929922498fce584fa221fb4aef7
goal: Projekte über Dashboard-Aufgaben öffnen, persönliche Aufgaben nach Frist und Priorität ordnen und Projektfarben aus Kategorien ableiten.
---

## Goal
Projekte über Dashboard-Aufgaben öffnen, persönliche Aufgaben nach Frist und Priorität ordnen und Projektfarben aus Kategorien ableiten.

## Inputs
AGENTS.md, Regeln zu Plänen, Firestore und Verifikation, Learnings zu Projektverweisen, Mehrfachleitungen und Bandkalender.

## Affected files
- src/components/dashboard/DashboardTasks.tsx und ggf. src/components/tasks/TaskContext.tsx verlinken bestehende Projekte.
- src/app/(app)/tasks/page.tsx und src/components/tasks/KanbanBoard.tsx steuern die Sortierung im persönlichen Board.
- src/types/models.ts, src/lib/firebase/converters.ts, src/lib/data/{categories,projects}.ts und src/hooks/useProjects.ts liefern konsistente Kategoriefarben.
- src/app/(app)/projects/, src/components/projects/ und src/lib/roleColors.ts zeigen Farbauswahl und abgeleitete Projektfarben.
- firestore.rules, src/lib/permissions.ts sowie tests/rules/escalation.test.ts und tests/unit/ sichern Rechte und Verhalten.

## Risks / Unknowns
Vorhandene uncommittete Änderungen behalten. Bandorganisation bleibt offen. Bestandskategorien ohne Farbe brauchen einen stabilen Fallback. Gelöschte Kategorie grau darstellen und Referenz bei fremden Änderungen erhalten. Farbladen darf den Timerstart nicht verzögern.

## Done criteria
Aufgabentitel und Projektnamen führen zu getrennten Zielen. Alle persönlichen Spalten zeigen früheste Termine zuerst. Kategorieänderungen gelten sofort für zugehörige Projekte, ohne dass jedes Projekt neu gespeichert werden muss.

## Milestones
### 1. Navigation und Reihenfolge
Der Hauptagent bearbeitet die Aufgabenansichten.
- [x] Projektnamen in allen Dashboard-Aufgaben einschließlich Abhängigkeiten verlinken. Fehlende Projekte und Ohne Projekt ohne Link anzeigen.
- [x] Im persönlichen Board je Status nach effektiver Frist, dann hoher Priorität und stabilem Schlüssel sortieren. Undatierte zuletzt, sonstige Boards unverändert.

### 2. Kategorien
Der Implementer stellt die gemeinsame Farbe bereit.
- [x] Zufällige, änderbare Farbe aus bestehenden Tokens pro Kategorie speichern und validieren. Rules und Berechtigungsspiegel abgleichen, mehrstufige Tests ergänzen.
- [x] Projektfarbwahl durch abgeleitete Farbe ersetzen, ohne Kategorie grau. Projektwechsel, Altbestand und alle Farbanzeigen einschließlich direkter Projektleser berücksichtigen.

### 3. Prüfung
Der Hauptagent prüft zentral.
- [x] Sortierung und Farbvererbung testen. Typecheck, Lint, Build, Unit- und Rules-Tests der Reihe nach prüfen. Browserprüfung inklusive Links, Bandgründung und Beitritt, Berechtigungsmatrix und Review dokumentieren.

## Log
- 2026-12-30 17:51 Aktive Mitglieder und Admins verwalten Kategorien einschließlich Palettenfarbe, Viewer lesen nur. Altbestände ohne Farbe erhalten per Kategorie-ID einen stabilen Wert.
- 2026-12-30 17:54 Persönliche Aufgaben und Dashboard teilen dieselbe Sortierung. Chrome in isolierter Testkopie mit Emulatoren für Bandgründung, Beitritt, Projekt- und Aufgabenlinks, drei Boardspalten, Zufallsfarbe, Bearbeiten, Vererbung und neutrale Farbe bei fehlender Kategorie geprüft. Review abgeschlossen, Häkchen nutzt Theme-Token. Typecheck, Lint, Build, 168 Unit-, 114 Rules- und 9 Sendertests bestanden.

## Completion
Projektlinks, persönliche Sortierung und Kategoriefarben sind lokal umgesetzt und geprüft.
