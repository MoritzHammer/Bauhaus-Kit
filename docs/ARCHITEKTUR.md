# ARCHITEKTUR.md: Grundentscheidungen für Aufbau und Sicherheit

Gilt für jede App mit diesem Kit und liegt dort als `kit/ARCHITEKTUR.md`. Neue Apps übernehmen diese Entscheidungen, statt sie neu zu treffen. Eine Abweichung steht mit Grund in der `AGENTS.md` der App. Werte und Oberfläche regelt `RULES.md`.

**Kit** heißt: Das Kit setzt es um, die App muss es nur benutzen. **App** heißt: Das Kit kann es nicht abnehmen, die App baut es nach dieser Regel.

## 1. Rahmen

- Höchstens fünf Nutzer, kleiner Server zu Hause, Docker hinter Reverse Proxy und Authelia.
- Ein Programm in Rust (Axum), eine SQLite-Datei, Oberfläche aus HTML, CSS und JavaScript-Modulen im Programm eingebettet.
- Kein Framework und kein Buildschritt für die Oberfläche, keine zweite Datenbank, kein zusätzlicher Dienst. Das kostet Speicher und Pflege und bringt bei fünf Nutzern nichts.
- Keine fremden Skripte, Schriften oder Zähler. Alles kommt vom eigenen Server.

## 2. Aufbau

| Schicht | Ort | Regel |
| --- | --- | --- |
| Start | `src/main.rs` | Baut `Kit::init` und `app(…)`, sonst nichts |
| Bereich | `src/<bereich>.rs` | Routen, Abfragen und Tests eines Bereichs in einer Datei, ab 600 Zeilen aufteilen |
| Daten | `migrations/` | Nummeriert, nur ergänzen, nie ändern |
| Ansicht | `web/js/<ansicht>.js` | Eine Datei je Ansicht, bekommt `{ root, params, query, signal, onLeave }` vom Router |
| Einstellungen | `web/js/settings.js` | Nur Inhalt, den Aufbau gibt das Kit vor |
| Kit | `kit/`, `web/kit/` | Kopie, nie in der App ändern |

- Zustand, zu dem man zurückwill (Unterseite, Teil, Suche), steht in der Adresse.
- Was für den Nutzer gilt, liegt am Server. Was für das Gerät gilt (Modus, Hintergrund, Seitenleiste), liegt in `localStorage` und wird vor dem ersten Zeichnen gesetzt.
- Daten fremder Dienste werden in SQLite zwischengespeichert. Fällt der Dienst aus, bleibt die App benutzbar. (Kit: `fetch.rs`)
- Tabellen mit `kit_` am Anfang gehören dem Kit.

## 3. Sicherheit

| Thema | Entscheidung | Umgesetzt |
| --- | --- | --- |
| Anmeldung | Authelia meldet an, die App speichert keine Passwörter. `Remote-User` gilt nur von Adressen in `TRUSTED_PROXIES`. Ohne diese Angabe oder mit einem offenen Netz startet die App nicht. | Kit: `config.rs`, `auth.rs` |
| Erreichbarkeit | Der Container lauscht am Host nur auf `127.0.0.1` oder im Netz des Proxys. Der Proxy setzt `Remote-User` selbst und verwirft den Wert des Browsers. | Kit: `docker-compose.yml` der Vorlage. Proxy: Betreiber |
| Zugriff | Alles unter `/api` liegt hinter der Anmeldung. Ein öffentlicher Pfad ist eine eigene, begründete Ausnahme. | Kit: `server.rs` |
| Trennung der Nutzer | Neues ist privat. Jede Abfrage filtert nach `user.id`. Fremdes ergibt 404, damit nicht erkennbar ist, dass es existiert. Jeder Bereich hat einen Test mit zwei Nutzern. | App, Vorbild `entries.rs` |
| Rollen | Es gibt Nutzer und einen Admin (`ADMIN_USER`). Ohne Angabe hat niemand Adminrechte. Handler der Verwaltung beginnen mit `kit.require_admin(&user)?`. Ausblenden in der Oberfläche ist kein Schutz. | Kit: `account.rs`. Aufruf: App |
| Fremde Seiten | Schreiben geht nur von der eigenen Seite, geprüft an `Origin` und `Sec-Fetch-Site`. Lesen ändert nie etwas. | Kit: `auth.rs`. Kein Schreiben per `GET`: App |
| Eingeschleustes HTML | Strenge CSP ohne Inline-Skripte und ohne `style`-Attribute, HTML nur über `render` und ``html`…` ``. | Kit: `server.rs`, `dom.js`, `check.mjs` |
| Fremdes HTML | Nur im abgeschotteten Rahmen. `allow-scripts` und `allow-same-origin` stehen nie zusammen. | Kit: `reader.js` |
| Dateien von Nutzern | Größe begrenzen, Typ am Inhalt prüfen statt am Namen, eigener Dateiname. Aktive Inhalte (HTML, SVG, Skripte) nie unter der eigenen Adresse ausliefern. | Bilder: Kit, `images.rs`, erzeugt jedes Bild neu und legt nie das Original ab. Wer ein Bild sehen darf, prüft die App. Importe: Kit, `transfer.rs`. Andere Dateien: App |
| Abrufe fremder Adressen | Nur `https`, keine internen Adressen, auch nicht nach Weiterleitung oder Namensauflösung. Grenzen für Zeit und Größe. Zugänge zu Diensten als Kopfzeile, nicht in der Adresse. | Kit: `fetch.rs`. Kein anderer Weg nach draußen: App |
| Links und Schlüssel | Mindestens 128 Bit Zufall, je Nutzer, einzeln widerrufbar. Öffentliche Eingaben haben eine Begrenzung der Anfragen. | App |
| Offline-Speicher | Nur ausdrücklich erlaubte Pfade, geleert bei 401, 403 und Nutzerwechsel. | Kit: `sw-core.js`. Liste: `web/sw.js` |
| Geheimnisse | Nur über Umgebungsvariablen, nie im Repository, im Log oder in Fehlermeldungen. | App |
| Fehler | Der Nutzer sieht einen verständlichen Satz, Einzelheiten stehen nur im Log. | Kit: `error.rs` |
| Container | Dateisystem nur lesbar, keine Sonderrechte, Grenzen für Speicher und Prozesse. | Kit: `docker-compose.yml` der Vorlage |

## 4. Daten nie verlieren

- Löschen setzt `deleted_at` und bietet „Rückgängig“ an. Endgültig gelöscht wird nur im Papierkorb, von Hand oder nach 30 Tagen. (Kit: `trash.rs`. Die App trägt jede Tabelle in `TRASH` ein)
- Ein Import zeigt vorher, was ankommt, und übernimmt ganz oder gar nicht. (Kit: `transfer.rs`)
- Schreiben, das zusammengehört, läuft in einer Transaktion mit `begin_write`. (Kit prüft)
- Vor jeder Umstellung der Datenbank entsteht eine Sicherung, sonst startet das Update nicht. Die letzten drei bleiben. (Kit)
- Jede Nacht entsteht eine weitere, die letzten sieben bleiben, dazu drei von Hand. Jede Kopie davon wird geöffnet und geprüft, bevor eine alte weicht. Alle stehen unter Einstellungen, Verwaltung. (Kit: `backup.rs`, `nightly.rs`)
- Diese Sicherungen liegen auf demselben Datenträger und enthalten keine Bilder. Eine regelmäßige Kopie an einen anderen Ort richtet der Betreiber ein.
- Ein Export ist keine Sicherung.

## 5. Prüfen und ausliefern

- Änderungen laufen über einen Pull Request. Zusammengeführt wird nur bei grüner Prüfung: `kit/check.mjs`, `cargo test`, Browser-Tests gegen das echte Programm.
- Ein Image entsteht nur aus einem Release mit Versionsnummer. Auf dem Server steht eine feste Version, nie `latest`.
- Vorher sichern, dann aktualisieren. Migrationen gehen nur vorwärts, der Weg zurück ist die Sicherung.
