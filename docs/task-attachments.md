# Dateianhänge einrichten

Materiallinks funktionieren mit Firestore. Für Dateien nutzt Veritrack einen privaten Supabase-Bucket. Die Edge Function prüft Firebase-Identität, aktuelle Bandrolle und Aufgabe. Mitglieder und Admins laden Dateien hoch oder löschen sie. Aktive Betrachter können sie herunterladen. Download-Links sind 60 Sekunden gültig.

## Supabase vorbereiten

1. Erstelle ein dediziertes Supabase-Projekt und wähle den Free-Tarif. Verwende für Veritrack eine EU-Region, wenn die Dateien in der EU gespeichert werden sollen.
2. Melde dich über die Supabase-CLI an, verknüpfe das Projekt und installiere die Migration aus dem Repo-Stammverzeichnis.

   ```bash
   supabase login
   supabase link --project-ref DEINE_PROJEKTREFERENZ
   supabase db push
   ```

3. Setze unter **Edge Functions → Secrets** die folgenden Werte. Die Firebase Web API Key findest du in der Firebase-Web-App-Konfiguration. Der Supabase-Dienstschlüssel bleibt im Funktionsruntime und wird nicht in die Web-App übernommen.

   | Variable | Wert |
   |---|---|
   | `FIREBASE_PROJECT_ID` | `veritrack-50e44` |
   | `FIREBASE_WEB_API_KEY` | Firebase Web API Key desselben Projekts |
   | `VERITRACK_WEB_ORIGIN` | Öffentliche App-Adresse und optional `http://localhost:3000`, kommasepariert und ohne abschließenden Schrägstrich |

4. Veröffentliche die Edge Function aus dem Repository. Die Konfiguration in `supabase/config.toml` lässt die Funktion Firebase-Tokens selbst prüfen.

   ```bash
   supabase functions deploy task-attachments --project-ref DEINE_PROJEKTREFERENZ
   ```

## Veritrack verbinden

Veröffentliche die neuen Firestore-Regeln für das Feld „Materiallinks“. Stelle beim Build der Web-App die öffentliche URL der Edge Function ein.

```dotenv
NEXT_PUBLIC_TASK_ATTACHMENTS_URL=https://DEINE_PROJEKTREFERENZ.supabase.co/functions/v1/task-attachments
```

Dieselbe Einstellung funktioniert in `.env.local` mit `NEXT_PUBLIC_USE_EMULATOR=false` und `npm run dev`. Verwende dann für eine Prüfung eine eigens angelegte Aufgabe. Prüfe mindestens einen Download und Upload mit einem normalen Mitglied, einen Download als Betrachter und einen Upload knapp unter 50 MB. Die Live-App übernimmt die URL beim nächsten Build.

Der Bucket begrenzt einzelne Dateien auf 50 MB. Das Veritrack-Kontingent für diesen Bucket beträgt insgesamt 1 GB. Der Dialog zeigt den verfügbaren Platz. Größere Dateien können als SwissTransfer-Link in der Aufgabe stehen. Das Supabase-Projekt und seine Plattformkontingente können den Dateizugriff unabhängig von Firebase begrenzen.

## Speicher aufräumen

Der Dienst räumt abgebrochene Uploads und unterbrochene Löschvorgänge bei späteren Uploads auf. Wird eine Aufgabe gelöscht, stellt der Dienst für ihre Anhänge keine neuen Download-Links mehr aus. Bereits ausgestellte Links laufen innerhalb von 60 Sekunden ab.

Fertige Dateien gelöschter Aufgaben belegen weiter Speicher. Suche ihre Einträge in Supabase in `public.task_attachments` nach `band_id`, `project_scope`, `task_id` und `task_version`. Nach Prüfung, dass die zugehörige Aufgabe fehlt oder unter einer anderen Version neu angelegt wurde, lösche die Dateien im Storage-Dashboard aus dem Bucket `task-attachments`. Der Objektname entspricht der Spalte `id`. Entferne danach die zugehörigen Metadatenzeilen aus `public.task_attachments`. Nutze für das Löschen der Dateien das Storage-Dashboard oder die Storage-API.
