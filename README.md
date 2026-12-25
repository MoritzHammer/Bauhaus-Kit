# Bauhaus-Kit

Gemeinsame Grundlage für selbst gehostete Apps im Stil der Bibliothek: feste Werte, Bausteine, Server-Grundlage und automatische Prüfung.

| Ordner | Inhalt |
| --- | --- |
| `RULES.md` | Feste Werte und Regeln, zuerst lesen |
| `web/` | Tokens, Styles, Schriften, Dialog, Router, Theme, Sterne, Service Worker, dazu Bunt, Hintergründe, Seitenleiste und Reader |
| `rust/` | Anmeldung über Authelia, SQLite mit Sicherung vor Updates, Fehler, Web-Dateien |
| `tools/` | App anlegen, Kit einspielen, Regeln prüfen |
| `template/` | Kleine lauffähige App als Startpunkt |
| `demo/` | Alle Bausteine zum Ansehen: `node demo/server.mjs`, dann http://127.0.0.1:4180 |
| `docs/DESIGN.md` | Ausführliche Designsprache mit Seitenmustern |

## Neue App

```bash
node tools/new-app.mjs ../movies movies "Filme"
cd ../movies && cargo test
AUTH_MODE=none DATA_DIR=./data cargo run     # http://127.0.0.1:8080
```

Der Ordner darf ein frisch geklontes, leeres Repo sein.

## Bausteine nach Bedarf

Die Vorlage bringt Bunt und Hintergründe mit. Seitenleiste und Reader bindet eine App nur ein, wenn sie sie braucht. `demo/index.html` und `demo/demo.js` zeigen alles im Einsatz.

| Baustein | Style | Skript | Dazu im HTML |
| --- | --- | --- | --- |
| Bunt | `bunt.css`, nach den anderen Kit-Styles | schon in `theme.js` | Knopf mit `data-theme="bunt"` |
| Hintergründe | `backgrounds.css` | `initBackground()`, Auswahl mit `renderBackgroundPicker(el)` | `<html data-bg="schlicht">` |
| Seitenleiste | `sidebar.css` | `initSidebar()` | `<html data-sidebar="open">`, `.app-body` mit `<main>` und `<aside class="app-sidebar">`, Knopf mit `data-sidebar-toggle` |
| Reader | `reader.css` | `mountReader({ … })` in einer Ansicht | nichts |

Alle merken sich die Auswahl auf dem Gerät. Speichert eine App die Werte selbst, gibt sie bei Hintergrund und Seitenleiste `onChange` an.

Der Reader zeigt fremdes HTML in einem abgeschotteten Rahmen. Den Service Worker erreicht dieser Rahmen nicht: Offline fehlt dem Kapitel deshalb sein Style, der Text bleibt lesbar.

## Kit in einer App aktualisieren

```bash
node tools/sync.mjs ../movies
```

Ersetzt `kit/` und `web/kit/` und schreibt `kit.lock.json`. Wurde die Kopie in der App geändert, bricht der Befehl ab.

## Kit ändern

1. Hier ändern, nie in der Kopie einer App.
2. `node --test tools/check.test.mjs`, in `demo/` `npm test` und in `rust/` `cargo test --features testing`.
3. Version in `VERSION` und `rust/Cargo.toml` erhöhen, dann in die Apps einspielen und deren Tests laufen lassen.
