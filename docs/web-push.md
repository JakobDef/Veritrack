# Web Push für Veritrack

Das Postfach in Veritrack funktioniert über Firestore. Für Push bei geschlossener App ruft Supabase Cron einen Sender auf, der Firebase auf neue Hinweise prüft. Das passt in ein kostenloses Supabase-Projekt. Die Datei-Uploads können im selben Projekt laufen und sind für Push optional. Firebase-Konten und Datenbank bleiben im bestehenden Projekt.

Der Sender prüft ungefähr alle fünf Minuten. Änderungen erscheinen im geöffneten Postfach früher. Fristwarnungen werden frühestens ab 09:00 Uhr Wiener Zeit verschickt. Benachrichtigungen zu einer gemeinsamen Session werden nur für kurze Zeit verschickt, solange der Timer noch läuft. Supabase Free unterliegt Plattformlimits und kann ein inaktives Projekt pausieren. Die Häufigkeit und der Umfang der Firestore-Abfragen beeinflussen euer Firebase-Kontingent. Siehe die [Supabase-Tarife](https://supabase.com/pricing), [Cron-Dokumentation](https://supabase.com/docs/guides/functions/schedule-functions) und [Firestore-Kontingente](https://firebase.google.com/docs/firestore/quotas).

## Einrichtung

1. Erstelle oder verwende ein Supabase-Free-Projekt. Wähle eine EU-Region, wenn die Daten des Senders in der EU gespeichert werden sollen. Verknüpfe danach die Supabase-CLI mit dem gewünschten Projekt. `supabase db push` richtet die privaten Zustelltabellen ein. Die Migration für die optionalen Anhänge kann im selben Projekt liegen, ohne die Upload-Funktion zu veröffentlichen.
2. Erstelle im Google-Cloud-Projekt `veritrack-50e44` ein eigenes Dienstkonto für Push. Gib ihm **Cloud Datastore Viewer** (`roles/datastore.viewer`). Das ist projektweiter Lesezugriff auf Firestore. Der Sender liest im Betrieb nur die explizit konfigurierten Bands. Hinterlege die JSON-Datei ausschließlich als Edge-Function-Secret. Verwende dafür keinen Firebase-Admin-Schlüssel mit Schreibrechten. [IAM-Rollen für Firestore](https://firebase.google.com/docs/firestore/security/iam)
3. Erzeuge ein VAPID-Schlüsselpaar, zum Beispiel mit `npx --yes web-push generate-vapid-keys --json`. Setze die folgenden Secrets in Supabase unter **Edge Functions → Secrets**. Die beiden VAPID-Schlüssel müssen zusammenpassen. Belasse das Paar bei späteren Deploys, damit bestehende Geräteabos weiter funktionieren.

   | Variable | Wert |
   |---|---|
   | `FIREBASE_PROJECT_ID` | `veritrack-50e44` |
   | `GOOGLE_SERVICE_ACCOUNT_JSON` | Vollständige JSON-Datei des Nur-Lese-Dienstkontos |
   | `WEB_PUSH_BAND_IDS` | Erlaubte Firestore-Band-IDs, kommasepariert |
   | `WEB_PUSH_VAPID_SUBJECT` | Kontaktadresse im Format `mailto:deine-adresse@example.org` |
   | `WEB_PUSH_VAPID_PUBLIC_KEY` | Öffentlicher VAPID-Schlüssel |
   | `WEB_PUSH_VAPID_PRIVATE_KEY` | Privater VAPID-Schlüssel |
   | `WEB_PUSH_CRON_SECRET` | Eigenes zufälliges Geheimnis für den Zeitplan, z. B. aus `openssl rand -hex 32` |

4. Veröffentliche den Sender über `supabase functions deploy send-web-push --project-ref DEINE_PROJEKTREFERENZ`. In der Konfiguration akzeptiert nur der Funktionscode Anfragen mit dem Cron-Geheimnis. Die Funktion braucht keine URL in der Web-App und nimmt keine öffentlichen Versandaufträge entgegen.
5. Lege in **Supabase Vault** die Secrets `veritrack_push_function_url` und `veritrack_push_cron_secret` an. Die URL ist `https://DEINE_PROJEKTREFERENZ.supabase.co/functions/v1/send-web-push`. Das zweite Secret muss mit `WEB_PUSH_CRON_SECRET` übereinstimmen. Aktiviere die Erweiterungen `pg_cron` und `pg_net`. Lege den Job im SQL-Editor an.

   ```sql
   select cron.schedule('veritrack-web-push', '*/5 * * * *', $job$
     select net.http_post(
       url := (select decrypted_secret from vault.decrypted_secrets
         where name = 'veritrack_push_function_url'),
       headers := jsonb_build_object(
         'Content-Type', 'application/json',
         'Authorization', 'Bearer ' || (
           select decrypted_secret from vault.decrypted_secrets
           where name = 'veritrack_push_cron_secret'
         )
       ),
       body := '{}'::jsonb,
       timeout_milliseconds := 115000
     );
   $job$);
   ```

6. Veröffentliche die Firestore-Regeln für die privaten Geräteabos. Setze beim Web-Build ausschließlich den **öffentlichen** Wert `NEXT_PUBLIC_WEB_PUSH_KEY`. Die Web-App nutzt ihren normalen Login mit Firebase und braucht keinen Supabase-Schlüssel für Push.

## Aktivieren und prüfen

Öffne **Benachrichtigungen → Push auf diesem Gerät** und aktiviere Push. Auf iPhones und iPads muss Veritrack ab iOS/iPadOS 16.4 vom Homescreen geöffnet werden. Teste mit einem zweiten Bandkonto eine neue Zuweisung und eine Session, während das Fenster des Empfängers geschlossen ist. Wiederhole die Prüfung auf Android und Desktop. Prüfe danach, dass eine Abmeldung oder Deaktivierung weitere Meldungen auf dem Gerät beendet. [Web Push auf iOS und iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

Bei einer Unterbrechung zwischen der Annahme durch den Push-Anbieter und der Versandbestätigung kann der Sender denselben Hinweis erneut versuchen. Derselbe Push-Topic und dasselbe Benachrichtigungs-Tag fassen solche Meldungen zusammen, soweit der Anbieter oder Browser sie noch zusammenführen kann.

Eine direkte Zuweisung an ein anderes Mitglied erzeugt einen Push für Geräte mit aktivierten Zuweisungshinweisen. Fristerinnerungen werden unabhängig davon auch am Tag der Zuweisung geprüft. Das Versandfenster von 30 Minuten beginnt mit dem Serverzeitstempel der Zuweisung. Spätere Änderungen verlängern es nicht. Selbstzuweisungen und Aufgaben mit alten Zufallsschlüsseln lösen keinen Zuweisungs-Push aus. Offene Anfragen gelten direkt als zugewiesen. Frühere Ablehnungen und geschlossene Anfragen bleiben inaktiv.

Die Vorschau enthält nur die Art der Meldung. Aufgaben- und Banddaten erscheinen nach dem Öffnen und der normalen Zugriffsprüfung.
