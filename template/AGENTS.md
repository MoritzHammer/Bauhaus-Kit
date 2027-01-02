# AGENTS.md: Kit-Vorlage

Vor jeder Änderung `kit/RULES.md` lesen. Dort stehen die festen Werte, die Navigation, die Einstellungen und die Regeln. Vor Änderungen an Aufbau, Anmeldung, Daten oder Auslieferung zusätzlich `kit/ARCHITEKTUR.md`.

## Aufbau

- `kit/` und `web/kit/`: Kopie des Bauhaus-Kits. **Nie hier ändern**, sondern im Kit und dann neu einspielen.
- `src/`: ein Modul je Bereich mit Routen, Abfragen und Tests. Vorbild: `src/entries.rs`.
- `web/app.css`, `web/js/`: Eigenes dieser App. Eine Datei je Ansicht.
- `migrations/`: nur ergänzen, nie ändern.

## Arbeitsweise

- **Fehler beheben:** Zuerst mit einem Test nachstellen, der deswegen fehlschlägt. Erst dann ändern, bis er besteht. Der Test bleibt. Lässt sich der Fehler nicht im Test nachstellen, das mit Grund dazuschreiben.
- **Ursache vor Korrektur:** Erst belegen, woher der Fehler kommt (Meldung, Log, kleinster Fall), dann dort ändern, nicht am Symptom. Hilft eine Korrektur nicht, sie zurücknehmen, statt die nächste daraufzusetzen.
- **Fertig heißt geprüft:** „Fertig“ oder „behoben“ nur, wenn die Prüfungen unten seit der letzten Änderung gelaufen sind. Was nicht geprüft wurde, ausdrücklich nennen.

## Prüfen, vor jedem Commit

```bash
node kit/check.mjs
cargo test
(cd tests/e2e && npm ci && npm test)
```

Die Browser-Tests messen auch die Startzeit (`startTests`). Über der Grenze: erst die Ursache suchen, eine weitere Grenze nur mit Grund hier in der Datei. In der CI prüft zusätzlich cargo-deny die Abhängigkeiten und zizmor die GitHub-Abläufe.

Lokal starten: `AUTH_MODE=none DATA_DIR=./data cargo run`, dann http://127.0.0.1:8080.

## Neue Ansicht

1. Route in `web/js/app.js`, eigene Datei für die Ansicht.
2. Adresse in `designTests([...])` in `tests/e2e/app.spec.mjs` eintragen.
3. Neuer Bereich am Server: Pflichttest mit zwei Nutzern wie in `src/entries.rs`.
4. Neue Tabelle mit `deleted_at`: in `TRASH` in `src/main.rs` eintragen, sonst fehlt sie im Papierkorb.
5. Jede Tabelle mit `user_id` braucht `REFERENCES users(id) ON DELETE CASCADE`, sonst lässt sich das Konto nicht löschen.
6. Was ein Zugangsschlüssel darf, steht in einer eigenen Funktion wie `keys` in `src/entries.rs`. Löschen und Verwaltung gehören nie dazu.
7. Eintragen und Ändern mit `sendOrKeep` aus `outbox.js`, wenn es auch Stunden später noch richtig ist.
8. Neue Tabelle mit `user_id`, neuer fremder Dienst, neuer Name in `localStorage` oder neues Cookie: in `src/legal.json` beschreiben, daraus entsteht die Datenschutzerklärung. Eine neue Seite ohne Anmeldung braucht die Links zu Impressum und Datenschutz und gehört in `legalTests` unter `guests`.
9. Sollen Daten offline lesbar sein, den Pfad in `web/sw.js` unter `apiCache` eintragen.
