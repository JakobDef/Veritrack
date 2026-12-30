---
status: done
created: 2026-12-30
updated: 2026-12-30
base: f41f946f0b2c8929922498fce584fa221fb4aef7
goal: Projekte schneller organisieren, Abhängigkeiten leichter finden und Aufgaben mit Benachrichtigung direkt zuweisen.
---

## Goal
Projekte schneller organisieren, Abhängigkeiten leichter finden und Aufgaben mit Benachrichtigung direkt zuweisen.

## Inputs
AGENTS.md, Regeln zu Plänen, Firestore, Dokumentation und Verifikation, Learnings zu Bandkalender, Task-Transaktionen, Push und Zeitverlauf. Bandorganisation bleibt offen.

## Affected files
- src/app/(app)/dashboard/page.tsx und src/components/dashboard/DashboardTasks.tsx verteilen Informationen auf beide Spalten.
- src/app/(app)/projects/{page,[projectId]/page}.tsx, src/components/projects/ProjectForm.tsx, src/lib/{projectOwner,data/projects}.ts verwalten Filter, Kategorie und Projektleitungen.
- src/components/tasks/TaskDialog.tsx und neue DependencyPicker.tsx bieten Suche und Projektauswahl.
- src/components/tasks/{KanbanBoard,TaskContext}.tsx, src/app/(app)/tasks/page.tsx und src/lib/data/tasks.ts entfernen Rückmeldungen.
- src/types/models.ts, src/lib/{firebase/converters,permissions,personalDashboard,notifications}.ts, firestore.rules und supabase/functions/send-web-push/events.mjs führen Daten, Rechte und Zustellung zusammen.
- tests/unit/, tests/rules/escalation.test.ts und supabase/functions/send-web-push/events.test.mjs prüfen Altbestand und neue Abläufe.

## Risks / Unknowns
Einzelne ownerId nur als Fallback ohne ownerIds lesen. Eine explizit leere Liste bleibt leer. Rules-Zugriffsbudget bei mehreren Leitungen beachten. Frühere Ablehnungen und geschlossene Antworten nicht unbemerkt reaktivieren. Keine Flut alter Push-Mitteilungen auslösen.

## Done criteria
Alle drei Pakete funktionieren für neue und bestehende Dokumente. Rollen bleiben gewahrt. Browser- und Testresultate sowie die Berechtigungsmatrix stehen im Log.

## Milestones
### A. Projekte und rechte Spalte
Alle Leitungen sehen ihre Projekte und Fristen.
- [x] Projektliste standardmäßig aktiv filtern und über Kategorie-Plus das Formular mit vorausgewählter Kategorie öffnen.
- [x] Mehrfachwahl mit Avataren im Dropdown, Anzeige, ownerIds, kompatible Leser, Schreibpfade, Rules und Berechtigungen umsetzen. Projektfristen in Dashboard, In-App und Push für jede Leitung auswerten.
- [x] Hauptagent verschiebt Abhängigkeiten und Projektübersicht rechts neben persönliche Aufgaben. Mobile Reihenfolge, Timer und Verlauf erhalten.

### B. Voraussetzungen
Auch große Aufgabenlisten sind durchsuchbar.
- [x] Hauptagent integriert im TaskDialog nur den Voraussetzungenbereich mit aufklappbaren Projektgruppen inklusive Ohne Projekt und Suche. TaskReference[] und taskKey erhalten, Selbstbezüge und Duplikate ausschließen, Entfernen ermöglichen.

### C. Direkte Zuweisung
Zugewiesene Aufgaben erscheinen sofort ohne Antwort.
- [x] Aufgabenleser, Transaktionen, Rules und Berechtigungen auf direkte Zuweisung umstellen. Altbestand und erneute Zuweisungen berücksichtigen.
- [x] Antwortaktionen, Anfragetexte und Bestätigungsgruppe entfernen. Persönliche und unbesetzte Aufgaben weiterhin vollständig gruppieren.
- [x] In-App und Push für neu zugewiesene Empfänger mit stabilen Ereignis-IDs auslösen. Fristen und freigegebene Aufgaben erhalten.

### Gemeinsame Schnittstellen und Prüfung
A bearbeitet nur Projektteile, C nur Aufgabenteile der geteilten Modelle, Converter, Rules, Berechtigungen, Fristen und Tests. Im personalDashboard gehört ledProjects zu A, die Aufgabengruppen zu C. Im Dashboard bearbeitet der Hauptagent Layout, Relations und Antwortaktionen. Im TaskDialog bleibt draft.dependencies bei B, die Zuweisung bei C. Nur gezielte Änderungen an gemeinsamen Dateien.
- [x] Mehrfachleitung, alte Dokumente, Filter, Suche, Zustellung und mehrstufige Rules-Fälle testen. Hauptagent prüft zentral Typecheck, Lint, Build, Unit-, Rules- und Sender-Tests, Browser inklusive Bandgründung und Beitritt sowie Review.

## Log
- 2026-12-30 17:36 Aufgaben direkt durch aktive Mitglieder und Admins zuweisbar. Viewer lesen nur. Keine Rolle kann Rückmeldungen schreiben. Alte Ablehnungen und geschlossene Antworten bleiben bis zur Entfernung der Zuweisung erhalten. Bei neuen Fremdzuweisungen dient ein Serverzeitstempel als unveränderliche Ereignis-ID.
- 2026-12-30 17:36 Projektmatrix geprüft. Aktive Admins und Mitglieder dürfen erstellen, bearbeiten und als neue Leitungen gewählt werden, Viewer nur lesen. Nur Admins löschen Projekte. Leitungen ändern keine Rechte. Sieben Leitungen erlauben je einen Rules-Zugriff plus Kategorie und zwei Prüfungen des Akteurs. ownerIds ist maßgeblich, ownerId spiegelt die erste Person für ältere Clients.
- 2026-12-30 17:38 14 Dashboard- und Inbox-Tests sowie neun Sendertests bestanden. Inaktive Altzuweisungen im Formular entfernen und speichern, danach erneut zuweisen. Alte UUIDs lösen bei Änderungen keinen Push aus. Der aktualisierte Supabase-Sender und die Regeln sind vor dem neuen Client zu veröffentlichen.
- 2026-12-30 17:40 Review-Nachprüfung ergänzt. Push-Fristen unabhängig von Zuweisungseinstellungen auch am selben Tag auswerten. Neue Zuweisungszeitpunkte per Rules an request.time gebunden. Zusätzliche Tests für Empfängerwechsel und manipulierte Zeitwerte.
- 2026-12-30 17:41 Review abgeschlossen. Herabgestufte Betrachter erhalten keine Aufgaben- und Projektmeldungen. Typecheck, Lint, Build, 164 Unit-, 113 Rules- und 9 Sendertests bestanden. In Chrome zwei Testkonten mit lokalen Emulatoren für Bandgründung, Beitritt, Kategorie-Plus, Aktivfilter, Doppelspitze, 200 Aufgaben, Suche, Mobilansicht, Zuweisung, Postfach und Rollenwechsel geprüft. Kein produktiver Versand.

## Completion
Alle drei Pakete sind lokal fertig. Für die Veröffentlichung zuerst Regeln und Push-Sender, anschließend die Web-App aktualisieren.
