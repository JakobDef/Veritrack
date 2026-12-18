---
status: in-progress
created: 2026-12-15
updated: 2026-12-18
base: b92c568dd1348a1ce42edfe6ba7513bc5015b6a8
goal: Veritrack um Projektverantwortung, verbindliche Aufgabenplanung, Anhänge und persönliche Benachrichtigungen erweitern.
---

## Goal

Veritrack um Projektverantwortung, verbindliche Aufgabenplanung, Anhänge und persönliche Benachrichtigungen erweitern.

## Inputs

- `AGENTS.md` sowie die Regeln für Pläne, Verifikation und Firestore-Änderungen.
- Die Learnings zu Abrechnungsfeldern, lokalen Datumswerten, verdeckten Firestore-Fehlern und zusammengesetzten Indizes.
- Die abgeschlossenen Pläne für Dashboard-Timer, Abrechnung, gemeinsame Sessions und Homescreen-Installation.
- Bestehende Modelle für Band, Projekt, Aufgabe und Zeiteintrag, Firestore-Zugriff über Client-SDK und Sicherheitsregeln sowie das Kanban und die bandbezogenen Dashboard-Abfragen.

## Affected files

- `src/types/models.ts` und `src/lib/firebase/{paths,converters}.ts` für neue Felder, Unterkollektionen und Fallbacks.
- `src/lib/data/{projects,tasks}.ts`, Projektrouten und `src/components/{projects,tasks}/` für Kategorien, Projektleitung, Zuweisungen und Abhängigkeiten.
- `src/lib/permissions.ts`, `firestore.rules`, `firestore.indexes.json` und `tests/{unit,rules}/` für Berechtigungen, Abfragen und kompatible Altbestände.
- `src/app/(app)/dashboard/` und `src/hooks/` für persönliche Aufgaben, Bestätigungen und Aktionen.
- Geplante Backend-Module für transaktionale Workflows, Zustellung und Dateiverwaltung. Die konkrete Struktur folgt der Wahl des Deployments.
- Geplante Storage-Regeln, ein Service Worker und UI für Postfach und Benachrichtigungseinstellungen.

## Risks / Unknowns

- Zuständigkeit ist rein organisatorisch. Vorgeschlagene Auslegung für die Band mit sieben Personen: Admins und Mitglieder dürfen bandweit Kategorien, Projekte und Aufgaben anlegen, bearbeiten und zuweisen. Betrachter lesen weiterhin. Projektlöschung bleibt zunächst beim Admin. Bandverwaltung, Abrechnung und fremde Zeiteinträge behalten ihre eigenen Zugriffsregeln.
- Ein Projekt hat eine optionale Hauptzuständigkeit. Aufgaben dürfen mehrere Personen und auch kein Projekt haben. Alle zugewiesenen Personen sehen dieselbe Aufgabe. Eine Erledigung gilt für alle. Zusagen dienen der Koordination und sind keine Voraussetzung für den Abschluss.
- Kommentare und E-Mail später. Die Beschreibung dient als Nachricht. Für große Datenmengen gibt es SwissTransfer-Links, für Anhänge ein Limit von 50 MB je Datei.
- Ziel ist der Betrieb ohne Blaze. Bestehende Firebase-Anmeldung und Firestore behalten. Aufgaben und Abhängigkeiten über Firestore-Transaktionen im Client abwickeln. Für spätere Wiederholungen und Push einen geeigneten Dienst prüfen. Authentifizierung, Quoten, zeitgesteuerte Aufrufe, Betrieb bei Inaktivität und Ausfall prüfen. Keine automatische Tarifumstellung. Keine privilegierten Zugangsdaten im Browser.
- Für den Speicher ist Supabase Free ein Kandidat mit 1 GB insgesamt und 50 MB je Datei. Das entspricht etwa 20 maximal großen Dateien. Inaktivität kann das Projekt pausieren. Uploads daher unabhängig vom Aufgabenfluss halten. Quellen: [Supabase](https://supabase.com/pricing), [Firebase Storage und Blaze](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024), [FCM-Versand](https://firebase.google.com/docs/cloud-messaging/server-environment).
- Alte Aufgaben haben lediglich `assignedTo`. Als kompatibler Standard bleiben alte Zuweisungen wirksam. Die neue Bestätigung greift bei neuen oder geänderten Zuweisungen.
- Bei Projektlöschung, Sperre oder Austritt müssen Aufgaben sichtbar handhabbar bleiben. Freigabe und neue Benachrichtigungen setzen eine aktive Mitgliedschaft voraus.
- Browser-Tests können die echte Installations- und Push-Zustellung auf iOS und Android nur ergänzen. Für Push ist ein Test auf tatsächlichen Geräten vorgesehen.

## Done criteria

Admins und Mitglieder können Aufgaben planen und korrekt adressieren. Mitglieder sehen ihre Aufgaben, bestätigen Zuweisungen einzeln und erkennen, wodurch eine Aufgabe blockiert ist. Die Anwendung verhindert unzulässige Statusübergänge auch bei gleichzeitigen Aktionen. Anhänge und Benachrichtigungen folgen denselben Bandgrenzen wie Aufgaben. Der Timer bleibt unmittelbar erreichbar und Abrechnungsdaten bleiben im Admin-Bereich. Alte Dokumente funktionieren ohne verpflichtende Migration.

## Milestones

Für die erste nutzbare Version die Pakete 1 bis 3 gemeinsam an einem echten Release erproben. Paket 2 in drei Lieferungen teilen. Zuerst Anfragen mit Rückmeldung, danach Abhängigkeiten und Serien. Schon bei der ersten Lieferung den Eingang im Dashboard und eindeutige Ereignis-IDs vorsehen. Nach Paket 3 können Dateiupload und Benachrichtigungen unabhängig voneinander starten. Links funktionieren bereits mit der ersten Aufgabenanfrage. E-Mail ist optional.

### 1. Projektstruktur und Zugriff

Projekte erhalten eine optionale Kategorie und eine sichtbare Zuständigkeit.

- [x] Die oben beschriebene Matrix in Firestore-Regeln, UI-Berechtigungen und Tests umsetzen. Bearbeiten von Löschen trennen. Testen, dass Zuständigkeit weder Rechte verleiht noch anderen die Bearbeitung entzieht.
- [x] Kategorie und Projektleitung in Projektformular, Übersicht und Details ergänzen. Aufgabenmodell und bestehende Listen für alte Dokumente ohne diese Felder kompatibel halten.
- [x] Kategorien pro Band anlegen, umbenennen und entfernen. Projekte nach Kategorie mit Anzahl gruppieren, „Ohne Kategorie“ für Altbestände und entfernte Kategorien verwenden. Gruppen einzeln auf- und zuklappen, Zustand pro Nutzer und Band merken. Suche zeigt Treffer auch in geschlossenen Gruppen. Statusfilter und „Meine Projekte“ kombinieren. Tags erst bei Bedarf an überlappenden Filtern ergänzen.
- [x] Bei Austritt oder Rollenwechsel verwaiste Zuständigkeiten sichtbar machen und eine Neuzuweisung erlauben.

### 1.5. Dashboard-Start nach Anmeldung

Der Dashboard-Rahmen erscheint nach der Anmeldung. In der Wartezeit zeigt das Dashboard, ob Profil, Band oder Mitgliedschaft geladen wird.

- [x] Die zuletzt bestätigte Band als lokalen Hinweis pro Benutzer speichern. Nach Auflösung der Anmeldung Profil, Band und eigenes Mitgliedsdokument für den Hinweis parallel laden. Sobald das Profil vorliegt, die aktive Band anhand der gültigen Mitgliedschaften bestimmen und bei einer Abweichung auf den bestätigten Pfad wechseln.
- [x] Dashboard und Timer progressiv rendern. Cache und Bandhinweis als Ladehilfe verwenden. Banddaten und Aktionen erst nach Bestätigung von Benutzer, Band und aktiver Mitgliedschaft anzeigen. Bei Konto- oder Bandwechsel alte Ergebnisse verwerfen. Nachstehende Bereiche laden unabhängig, sobald ihre Voraussetzungen vorliegen.
- [x] Ladephasen, leeren Zustand und Fehler unterscheiden. Bei vorübergehenden Fehlern einen Neuversuch anbieten. Die Dauer von Auth, Profil, Band und Mitgliedschaft unabhängig messen und als lokale Entwicklungsdiagnostik ohne Benutzerdaten anzeigen.
- [x] Im Browser gegen die Emulatoren Anmeldung, warmen Reload, verzögerte Antworten, Fehler mit Neuversuch, Konto- und Bandwechsel sowie ungültige Hinweise prüfen. Timerstart und Navigation für gültige Mitgliedschaften testen und die Zeiten bis zum Dashboard-Rahmen und zum bedienbaren Timer erfassen.

### 2a. Gemeinsame Aufgaben und Anfragen

- [x] Bandweite Aufgabenansicht mit „Ohne Projekt“, „Meine Aufgaben“ und Projektfilter ergänzen. Projektlose Aufgaben unter `bands/{bandId}/tasks/{taskId}` mit `projectId: null` führen. Bestehende Projektpfade weiter lesen. Pfadtypen, Converter, Abfragen, Regeln und Direktlinks für beide Formen testen. Verwaiste Aufgaben aus gelöschten Projekten separat behandeln.
- [x] Eine gemeinsame Aufgabe pro Termin speichern. Der erste gültige Abschluss entfernt sie bei allen aus den offenen Listen und beendet alle ausstehenden Anfragen. Erinnerungen und dauerhafte Abschlussereignisse gehören zur späteren Zustellung. Test mit zwei Empfängern, davon einer noch ohne Zusage.
- [x] Aus Projekt und Dashboard eine Anfrage mit optionalem Projekt, Aufgabe, Nachricht im Beschreibungsfeld, Absender, Empfängern, optionaler Frist und Material erstellen. Im bestehenden Kanban führen. Rückmeldung für den Absender sichtbar machen. Vorschlag für mehrere Empfänger ist gemeinsame Bearbeitung, eigene Ergebnisse wie getrennte Instrumentenspuren bekommen je eine Aufgabe. Selbstzuweisungen gelten als angenommen.

- [x] Zustände pro zugewiesener Person definieren, mindestens ausstehend und angenommen. Ablehnen mit optionalem Grund als vorgeschlagenen Workflow bestätigen. Mehrere Personen können unabhängig reagieren. Jede Person schreibt ihren eigenen Zustand. Erneutes Zuweisen erzeugt für die betroffene Person eine offene Bestätigung.

### 2b. Abhängigkeiten und Dringlichkeit

- [x] Voraussetzungen über stabile Aufgabenreferenzen innerhalb derselben Band modellieren. Die Anzeige nennt offene Voraussetzungen und ihr Projekt. Beim Entfernen, Archivieren und Wiederöffnen einer Voraussetzung die Wirkung auf nachgelagerte Aufgaben festlegen. Vorschlag: Wiederöffnen blockiert noch offene Nachfolger, abgeschlossene Aufgaben bleiben historisch abgeschlossen.
- [x] Abschluss und Rückmeldung in Client-Transaktionen ausführen und Schreibrechte über Firestore-Regeln absichern. Abhängigkeiten über mehrere Ebenen zulassen. Bei einem Kreis können Bandmitglieder eine Voraussetzung entfernen.
- [x] Offene Voraussetzungen erlauben „In Arbeit“ und sperren ausschließlich „Fertig“. Das gilt beim Erstellen, Verschieben und Bearbeiten. Auch laufende Aufgaben zeigen weiter an, wer wem zuarbeitet. Timer und manuelle Zeiteinträge bleiben möglich. Der Blockierstatus steht in Kanban, Aufgabendetail und Dashboard.
- [x] Gespeicherte und effektive Priorität getrennt halten. Beispiel: Muss eine Aufgabe mit hoher Priorität bis Freitag fertig werden, erhalten ihre offenen Voraussetzungen dieselbe Dringlichkeit als Hinweis auch über mehrere Ebenen. Die ursprüngliche Priorität und eigene Frist bleiben bearbeitbar. Die Anzeige nennt die auslösende Aufgabe und ihre Frist. Erledigte oder entfernte Folgeaufgaben beeinflussen die berechnete Dringlichkeit nicht mehr.
- [x] Tests für persönliche Bestätigungen, Altzuweisungen, bandübergreifende Ablehnung, bearbeitbare Kreise, parallele Änderungen und blockierten Abschluss in der App sowie transitive Dringlichkeit ausführen.

### 2b.1. Direkte Aufgabenänderungen über Firestore

- [x] Den separaten Aufgabendienst durch Client-Transaktionen ersetzen. Beim Abschluss alle direkten Voraussetzungen prüfen, ohne App-Limit für ihre Anzahl. Kreise dürfen bestehen und lassen sich über den Editor auflösen.
- [x] Firestore-Regeln für Bandzugriff, unveränderliche Metadaten und eigene Rückmeldungen prüfen. Direkte Firestore-Schreibvorgänge können die Abschlusssperre der App umgehen, sofern die Rolle die Aufgabe bearbeiten darf.
- [x] Den Ablauf im Browser und mit den Projektprüfungen bestätigen.

### 2c. Wiederkehrende Aufgaben

- [ ] Serien für tägliche, wöchentliche und monatliche Termine mit Intervall, Startdatum und optionalem Ende vorsehen. Vorschlag für den 31. ist der letzte gültige Monatstag mit Rückkehr zum 31. im Folgemonat. Termine aus der ursprünglichen Regel in der Bandzeitzone ableiten.
- [ ] Pro Termin eine eigene Aufgabe mit stabiler ID aus Serie und Datum erzeugen, rechtzeitig vor dem längsten Erinnerungsvorlauf. Eine Serie kann mehreren Personen zugewiesen sein und ohne Projekt bestehen. Beim Abschluss nur den aktuellen Termin schließen. Bereits vergebene Zusagen für die Serie übernehmen. Für jede Folge eigene Frist und Erinnerungen führen.
- [ ] Einzeltermin verschieben oder auslassen, Serie pausieren oder ab einem Datum ändern und beenden. Historie erhalten. Abhängigkeiten zunächst pro Termin setzen. Keine alten Blockaden automatisch kopieren.
- [ ] Parallele Aufrufe, Nachholen nach Ausfall, Monatsende, Zeitumstellung, verspätete Erledigung und doppelte Benachrichtigungen testen.

### 3. Persönliches Dashboard

Der Timer bleibt an seiner bisherigen Position. Die Aufgabenansicht zeigt konkrete nächste Aktionen.

- [x] „Wer wartet auf mich?“ und „Auf wen warte ich?“ aus beiden Richtungen der Abhängigkeiten berechnen, mit Namen, Aufgabe, Folgefrist und Projekt. Unbesetzte Voraussetzungen ausdrücklich anzeigen. Unter „Meine Projekte“ offene Risiken der geleiteten Projekte anzeigen, auch ohne eigene Task-Zuweisung. Gelöschte Projekte aus aktiven Listen und Erinnerungen entfernen, da ihre Task-Dokumente bestehen bleiben.
- [x] Vollständige Liste über die heutige Vorschau von sechs Aufgaben hinaus anbieten. Beispielabnahme mit drei Konten und zwei Projekten. Gitarrenspuren → Content Editing → Social-Media-Post. Der Post ist Freitag fällig. Die erste Person sieht die Auswirkung auf Freitag, die zweite sieht beide Richtungen, die dritte sieht den offenen Schnitt. Mit jeder Erledigung verschwindet die entsprechende Abschlusssperre. Bereits begonnene Arbeit bleibt in ihrer Kanban-Spalte.

- [x] „Meine Aufgaben“ mit offenen Bestätigungen, fälligen und anstehenden Aufgaben sowie blockierten Einträgen strukturieren. Sortierung nach wirksamer Dringlichkeit und Frist, mit stabiler Reihenfolge bei Gleichstand. Einträge führen zum passenden Projekt und zur Aufgabe.
- [x] Bestätigungen und zulässige nächste Schritte direkt anbieten. Ladefehler von leeren Zuständen unterscheiden. Desktop und mobile Standalone-Ansicht prüfen.
- [x] Termine in der vereinbarten fachlichen Zeitzone auswerten. Aufgabenfristen nach dem Bandkalender Europe/Vienna bewerten. Serverseitige Erinnerungen gehören zu Paket 5. Bestehende Zeiteinträge bleiben nach lokalem Starttag gruppiert. Tests für Sommerzeit und Ansichten nahe Mitternacht ergänzen.
- [x] Browser-Test für Timerstart und Stoppen, gemeinsame Session, Aufgabenbestätigung, blockierte Karten und Navigation vom Dashboard ausführen.

### 4. Anhänge und Links

Aufgaben können interne Dateien und externe Referenzen enthalten.

- [x] Privaten Objektspeicher mit band- und aufgabenbezogenen Pfaden anbinden. Vor dem Ausstellen kurzlebiger Zugriffslinks Firebase-Identität, aktuelle Bandmitgliedschaft und Aufgabe prüfen. Grenze von 50 MB serverseitig durchsetzen, Restkontingent anzeigen und bei Erschöpfung SwissTransfer-Link anbieten. Upload, Liste und Download gegen aktuelle Mitgliedschaft und Rollen prüfen. Nur erlaubte Typen und Größen akzeptieren. Für externe Links nur Web-URLs und klar erkennbare Ziele zulassen.
- [x] Upload-Status, Wiederholen, Löschen und Bereinigung unvollständiger Uploads abdecken. Interne Dateiverweise ohne öffentliche Dauerlinks speichern. Große Audio-Dateien optional per Link teilen.
- [x] Zugriff als Mitglied, Betrachter, Außenstehender und nach Austritt testen. Zusätzlich Größenlimits, ungültige Dateitypen, fehlgeschlagene Uploads und gelöschte Aufgaben prüfen.
- [ ] Supabase-Projekt einrichten. Migration, geschützten Download-Link und einen Upload knapp unter 50 MB im gehosteten Dienst bestätigen. Danach die Web-App mit der Endpoint-URL bauen.

### 5. Postfach und Zustellung

Das In-App-Postfach funktioniert direkt über Firestore. Hintergrundzustellung erhält einen eigenen Sender.

#### 5a. Postfach in der App

- [x] Für offene Aufgaben und geleitete Projekte im persönlichen Postfach an Fristen erinnern. Standard sieben Kalendertage in Europe/Vienna, zwischen null und 30 Tagen einstellbar oder abschaltbar. Heute fällig bleibt bis zum Tageswechsel aktuell. Kurzfristige Zuweisungen zeigen ihre Frist direkt in der Anfrage. Erledigung, Entfernen oder Friständerung aktualisieren die Hinweise.
- [x] Die Mitteilung zur Auszahlung mit der ersten erfolgreichen Teilbuchung pro Aktion anlegen. Nur das betroffene Mitglied sieht sie und es werden weder Betrag noch Abrechnungsdaten übertragen. Später gesondert verbuchte Reststunden sind eine eigene Aktion.
- [x] Nur neu mitgenommene Personen einer gemeinsamen Session benachrichtigen. Der Direktlink führt zum Timer im Dashboard.
- [x] Zuweisungen und Freigaben aus dem aktuellen Aufgabenstand anzeigen, mit stabilen Kennungen und Links. Wiederzuweisung erzeugt einen neuen Schlüssel. Hinweise auf entfernte oder entzogene Aufgaben verschwinden.
- [x] Persönliches Postfach pro aktiver Band, ungelesenen Status und persönliche Fristeinstellungen umsetzen. Lesemarkierungen sind kontoübergreifend zwischen Geräten synchronisiert. Regeln begrenzen den Zugriff auf die adressierte Person.
- [x] Browser- und Regeltests für Zuordnung, Fristen, Auszahlung und Session abschließen.

#### 5b. Web Push

- [x] Hosting und Auslöser des vertrauenswürdigen Senders festlegen. Ereignisse mit persistenten IDs pro Empfänger und Kanal deduplizieren. Mitgliedschaft und Präferenzen beim Versand erneut prüfen. Tokens pro Konto und Gerät verwalten, beim Abmelden entkoppeln und bei ungültigen Tokens bereinigen.
- [x] Web Push über Service Worker nach ausdrücklicher Aktivierung umsetzen. Persönliche Kanäle pro Ereignis, diskrete Sperrbildschirmtexte ohne Abrechnungsdetails und Direktlinks zum Timer oder zur Aufgabe.
- [x] Hintergrund-Fristwarnungen nach Kalender der Band einplanen und bei Friständerung, Abschluss oder Entzug stornieren.
- [ ] Supabase auf Free einrichten und echte Hintergrundzustellung, doppelte Zustellversuche und Gerätewechsel auf installierter iOS-PWA sowie Android und Desktop mit dem gehosteten Sender prüfen.
- [ ] Optional nach Freigabe E-Mail mit Opt-in und Abmeldung ergänzen.

### 6. Einführung

Bestandsbands können die Funktionen schrittweise nutzen.

- [ ] Alte Dokumente ohne Kategorien, Projektleitung, Abhängigkeiten, Bestätigung und Anhänge gegen alle betroffenen Abfragen prüfen. Neue Pflichtfelder erst nach Rollout und bei dokumentiertem Bedarf setzen.
- [ ] Sicherheitsregeln und Indexdefinitionen gemeinsam mit UI-Permissions prüfen. Produktive Indexanforderungen separat gegen Staging prüfen. Admin-Abrechnungsansicht, eingefrorene Zeiteinträge und Benutzergrenzen gegen neue Lese- und Benachrichtigungspfade absichern.
- [ ] Typecheck, Lint, Build, Unit-Tests und Rules-Tests nach Repo-Protokoll ausführen. Band anlegen und beitreten im Browser wiederholen. Staging-Freigabe pro Phase und Rückrollpfad dokumentieren.

## Log

- 2026-12-15 14:36 Plan erstellt. Implementierung beginnt nach Freigabe der vorgeschlagenen Eckpunkte.
- 2026-12-15 15:00 Bandfeedback übernommen. Gemeinsamer Abschluss, flexible Bearbeitung, Serien, projektlose Aufgaben und 50-MB-Grenze eingeplant. Kostenfreien Betrieb vor der Integration prüfen.
- 2026-12-16 08:45 Phase 1 begonnen. Admins und Mitglieder erstellen und ändern Projekte, vergeben Zuständigkeiten und verwalten Kategorien. Nur Admins löschen Projekte. Betrachter lesen. Zuständigkeit verleiht keine Rechte.
- 2026-12-16 08:49 Projektübersicht und Formulare im Browser mit zwei Konten geprüft. Verwaiste Verweise bleiben bei anderen Änderungen erhalten. Das Speichern eines Projekts überdeckte im mobilen Test die Navigation, deshalb die Meldung über die Tab-Leiste versetzt.
- 2026-12-16 08:50 Phase 1 abgeschlossen. Typecheck, Lint, Build, 124 Unit-Tests, 95 Rules-Tests und Review erfolgreich. Chrome mit Desktop- und emulierter Handyansicht gegen lokale Emulatoren geprüft, einschließlich Bandanlage und Beitritt. Nächster Schritt ist Phase 2a.
- 2026-12-16 10:06 Phase 1.5 vor Phase 2a eingeplant. Die Anmeldung ist im beobachteten Zustand abgeschlossen. Profil, Band oder Mitgliedschaft stehen noch aus.
- 2026-12-16 10:12 Phase 1.5 im lokalen Chrome mit Emulatoren geprüft. Beim warmen Reload war die Eingabe nach 93 ms sichtbar und Start nach 158 ms bereit. Mit 6,3 s künstlicher Verzögerung waren es 125 ms und 6510 ms. Entwurf blieb beim Neuversuch erhalten. Profilfehler mit Neuversuch, ungültiger Hinweis, Bandanlage und Wechsel, Kontowechsel, Timer und Navigation erfolgreich geprüft. Die Live-Ursache ist noch offen.
- 2026-12-16 17:30 Phase 2a und 2b nach Live-Prüfung freigegeben. Ein separater Node-Dienst prüft aktive Schreibrollen und serialisiert Aufgabenmutationen. Mitglieder und Admins schreiben über den Dienst, Betrachter lesen über Firestore. Der Webclient benötigt nur die öffentliche Dienst-URL. Staging-Freigabe vor Veröffentlichung der sperrenden Regeln.
- 2026-12-17 10:16 Phase 2a und 2b lokal abgeschlossen. Typecheck, Lint, Build sowie 129 Unit-, 97 Rules- und 5 Backend-Tests erfolgreich. Chrome mit zwei Konten geprüft, einschließlich Bandbeitritt, projektloser Anfrage, Rückmeldung, gemeinsamem Abschluss, Materiallink und Abschlusssperre. Aufgaben gelöschter Projekte bleiben als schreibgeschützte Historie sichtbar und beeinflussen keine aktiven Abhängigkeiten. Staging und Live-Rollout brauchen einen Host für den Aufgabendienst. Nächster Implementierungsschritt ist Phase 2c.
- 2026-12-17 10:54 Phase 2b.1 umgesetzt. Der Webclient schreibt direkt über Firestore. Chrome mit zwei Konten, vier direkten Voraussetzungen und einem im Editor aufgelösten Kreis geprüft. Build, Lint, Typecheck, 129 Unit-Tests und 101 Regeltests bestanden. Für diese Phase wird kein separater Dienst benötigt.
- 2026-12-17 11:18 Paket 3 auf Wunsch vor Paket 2c begonnen. Als Bandkalender gilt Europe/Vienna. Bestehende Aufgabenzeitstempel bleiben lesbar. Neue Aufgabenfristen speichern den gewählten Kalendertag mit Mittag UTC und werden nach Wiener Tageswechsel bewertet.
- 2026-12-17 11:22 Paket 3 abgeschlossen. Build, Typecheck, Lint, 139 Unit- und 101 Regeltests bestanden. Abnahme im isolierten Chrome mit drei Konten und zwei Projekten, direkter Rückmeldung, auflösbarer Abschlusssperre, iPhone-Ansichtsbreite sowie Einzel- und gemeinsamen Timern. Keine Veröffentlichung.
- 2026-12-17 15:49 Paket 4 freigegeben. Private Anhänge laufen in Supabase Storage. Eine Edge Function prüft Firebase-Anmeldung, Bandmitgliedschaft und Aufgabe, bevor sie Dateien freigibt. Materiallinks bleiben in Firestore und funktionieren ohne eingerichteten Speicher. Keine Tarifänderung oder Veröffentlichung.
- 2026-12-17 15:53 Paket 4 implementiert und lokal geprüft. Build, Typecheck, Lint, 148 Unit-, 102 Rules- und 5 Backend-Tests sowie Deno-Check erfolgreich. Chrome mit drei Konten und nachgestelltem Dateidienst einschließlich Wiederholung nach Fehler und Löschbestätigung bestanden. Echte Supabase-Bereitstellung und 50-MB-Upload stehen aus.
- 2026-12-17 16:07 Paket 5 begonnen. Das Postfach und Fristen in der geöffneten App bilden 5a. Push bei geschlossener App folgt in 5b nach Entscheidung über den Sender. Anhänge bleiben davon unabhängig.
- 2026-12-18 11:49 Paket 5a abgeschlossen. Build, Typecheck, Lint, 153 Unit- und 108 Firestore-Regeltests erfolgreich. Chrome mit drei Konten und mobiler Ansicht bestätigt Zuweisung und Aufgabenlink, Lesestatus, Fristvorlauf, Sessionlink und den privaten Auszahlungshinweis. Demo-Prozesse beendet, Live-Dev unverändert. Paket 5b wartet auf die Wahl des Senders.
- 2026-12-18 11:51 Paket 5b freigegeben. Supabase Free übernimmt allein die geplante Zustellung und die Versandmarkierungen. Firebase bleibt führend für Bandzugriff, Geräteabos und fachliche Daten. Die Einrichtung erfordert keine Veröffentlichung der Upload-Funktion und keinen Firebase-Tarifwechsel.
- 2026-12-18 Paket 5b implementiert und lokal geprüft. Build, Typecheck, Lint, 157 Unit- und 110 Rules-Tests, 7 Sender-Tests, Deno-Check und lokale SQL-Migration erfolgreich. Chrome mit simuliertem Push bestätigt Opt-in, Einstellungen, Links und lokale Sperre bei Abmeldung. Supabase Free und ein echter Versand an installierte Geräte bleiben offen.
