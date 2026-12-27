# Bauhaus-Kit

Gemeinsame Grundlage für selbst gehostete Apps im Stil der Bibliothek: feste Werte, Bausteine, Server-Grundlage und automatische Prüfung.

| Ordner | Inhalt |
| --- | --- |
| `RULES.md` | Feste Werte und Regeln, zuerst lesen |
| `web/` | Tokens, Styles, Schriften, Dialog, Router, Theme, Sterne, Service Worker, dazu Bunt, Hintergründe, Seitenleiste und Reader |
| `rust/` | Anmeldung über Authelia, SQLite mit geprüften Sicherungen, nächtliche Aufgaben, Import und Export, Papierkorb, sichere Abrufe, Bilder, Fehler, Web-Dateien |
| `tools/` | App anlegen, Kit einspielen, Regeln prüfen |
| `template/` | Kleine lauffähige App als Startpunkt |
| `demo/` | Alle Bausteine zum Ansehen: `node demo/server.mjs`, dann http://127.0.0.1:4180 |
| `hugo/` | Hugo-Theme für statische Seiten (Start- und Infoseiten) mit Beispiel |
| `docs/ARCHITEKTUR.md` | Grundentscheidungen für Aufbau, Sicherheit, Daten und Auslieferung, kommt mit in jede App |
| `docs/DESIGN.md` | Ausführliche Designsprache mit Seitenmustern |

## Neue App

```bash
node tools/new-app.mjs ../movies movies "Filme"
cd ../movies && cargo test
AUTH_MODE=none DATA_DIR=./data cargo run     # http://127.0.0.1:8080
```

Der Ordner darf ein frisch geklontes, leeres Repo sein.

## Bausteine nach Bedarf

Die Vorlage bringt Bunt, Hintergründe, Einstellungen, Mehr, Suche, Tastenbefehle, Import, Export, Papierkorb und nächtliche Aufgaben mit. Seitenleiste, Reader und Diagramme bindet eine App nur ein, wenn sie sie braucht. `demo/index.html` und `demo/demo.js` zeigen alles im Einsatz.

| Baustein | Style | Skript | Dazu im HTML |
| --- | --- | --- | --- |
| Bunt | `bunt.css`, nach den anderen Kit-Styles | schon in `theme.js` | Knopf mit `data-theme="bunt"` |
| Hintergründe | `backgrounds.css` | `initBackground()`, Auswahl mit `renderBackgroundPicker(el)` | `<html data-bg="schlicht">` |
| Seitenleiste | `sidebar.css` | `initSidebar()` | `<html data-sidebar="open">`, `.app-body` mit `<main>` und `<aside class="app-sidebar">`, Knopf mit `data-sidebar-toggle` |
| Reader | `reader.css` | `mountReader({ … })` in einer Ansicht | nichts |
| Einstellungen | `settings.css` | `...settingsRoutes({ konto, darstellung, tools, hilfe, verwaltung })` in den Routen | Name in der Kopfzeile: `<a class="user-pill only-desktop" href="#/settings/konto" data-tab="settings" data-user-pill hidden>`, dazu `mountUserPill()` |
| Mehr | `settings.css` | `moreView({ groups })` als Ansicht für `/mehr` | letztes Ziel der unteren Leiste mit `data-tab="mehr"` |
| Suche | keiner | `searchView({ sources })` als Ansicht für `/suche`, Quellen aus `listSource`, `pageSource(routen)` oder eigene mit `find` | Ziel mit `data-tab="suche"` |
| Tastenbefehle | keiner | `initShortcuts([{ keys, label, run, sel }])`, dazu `shortcutsBlock()` unter Hilfe | nichts |
| Diagramme | `charts.css` | `kpis`, `columnChart`, `barList`, `yearHeatmap` aus `charts.js`, Ergebnis in `render` | nichts |
| Import, Export | keiner | `importBlock`, `exportBlock` unter Werkzeuge | nichts |
| Papierkorb | `settings.css` | `trashBlock()` unter Werkzeuge | nichts |
| Inhalts-Tabs | schon in `components.css` | `mountTabs(el, { label, tabs, query })` | nichts |

Einstellungen und Mehr brauchen `GET /api/me`. Am Server liefert das `.merge(account_routes(kit.clone(), env!("CARGO_PKG_VERSION")))`. `ADMIN_USER` legt fest, wer die Verwaltung sieht. Aufbau und Regeln: `RULES.md`, Abschnitte 3 und 4.

### Am Server

| Baustein | Einbinden | Dazu gehört |
| --- | --- | --- |
| Nächtliche Aufgaben | `Nightly::new(kit).trash(TRASH).job("Name", \|kit\| async move { … })`, `.merge(nightly.routes())`, in `main` `nightly.spawn()` | `jobsBlock()`, `NIGHTLY_TIME` (sonst 03:30, `off` schaltet ab) |
| Sicherungen | schon in `Nightly` und `account_routes` | `backupsBlock()` |
| Papierkorb | `trash_routes(kit, TRASH)` mit einer Liste aus `TrashKind` | Spalten `id`, `user_id`, `deleted_at` |
| Import | `import_routes(kit, …)` mit einem eigenen `Importer` | Vorbild `template/src/entries.rs` |
| Export | `csv_download`, `json_download` | nichts |
| Abrufe fremder Dienste | Feature `fetch`, `Fetcher::new(&kit)`, dann `json` mit Zwischenspeicher oder `bytes` | nichts |
| Bilder | Feature `images`, `Images::new(&kit.config, "poster")`, dann `store`, `serve` und nachts `sweep` | `DefaultBodyLimit::max(images::MAX_BYTES)` am Upload |

Die beiden Features stehen in `Cargo.toml` der App: `bauhaus-kit = { path = "kit/rust", features = ["fetch", "images"] }`. Wer sie nicht braucht, baut sie nicht mit.

### Sicherung zurückspielen

1. App anhalten, den Ordner `/data` kopieren.
2. Die gewählte Datei aus `/data/backups` als `/data/<app>.sqlite` ablegen, `<app>.sqlite-wal` und `<app>.sqlite-shm` löschen.
3. App in der Version starten, aus der die Sicherung stammt, oder in einer neueren.

Bilder liegen nicht in der Sicherung, sondern in eigenen Ordnern unter `/data`.

### Speichern auf dem Gerät

Bunt, Hintergründe, Seitenleiste und Reader merken sich die Auswahl auf dem Gerät. Speichert eine App die Werte selbst, gibt sie bei Hintergrund und Seitenleiste `onChange` an.

Der Reader zeigt fremdes HTML in einem abgeschotteten Rahmen. Den Service Worker erreicht dieser Rahmen nicht: Offline fehlt dem Kapitel deshalb sein Style, der Text bleibt lesbar.

## Hugo-Seite

```bash
node tools/sync-hugo.mjs ../meine-seite        # Theme nach themes/bauhaus-kit, Kit nach static/kit
cd ../meine-seite && node themes/bauhaus-kit/check.mjs .
```

In `hugo.toml`: `theme = "bauhaus-kit"`, Menü `[[menus.main]]` (3 bis 5 Einträge ergeben auch die untere Leiste am Handy, `params.icon` wählt das Symbol: home, info, list, mail, link, user, work, target, file, server), optional `[[menus.footer]]`. Mehrsprachig: `[languages.xx.menus]` je Sprache, der Umschalter erscheint von selbst, Texte des Themes liegen in `i18n/` (de, en) und lassen sich in der Seite überschreiben. Menüeinträge mit `url = "#abschnitt"` und `params.section = "abschnitt"` führen zu Ankern und zeigen beim Scrollen den aktuellen Abschnitt (`aria-current="location"`). `[[menus.profile]]` erscheint im Handy-Menü. Kopf: `params.ogImage`, `ogLocale`, `noindex`, `manifest`, `appleTouchIcon`; `params.scrollProgress = true` zeigt Lesefortschritt (Balken oben, Prozent unten rechts). Eigenes gehört in `layouts/partials/head-extra.html`, `body-end.html` oder ein eigenes `logo.html`. Dienst-Raster: `partial "app-grid.html"` mit Liste aus `name`, `url`, `icon` (Dateien `<icon>-light.svg` und `-dark.svg`). Die Startseite liest `links:` im Frontmatter von `content/_index.md` als Linkkarten. Shortcodes: `button`, `hint`. Ein lauffähiges Beispiel (zweisprachig, mit Ankern und App-Raster) liegt in `hugo/example/`. Die Seite muss unter `/` ausgeliefert werden (Schriften liegen unter `/kit/fonts/`). Eigene Styles kommen nach `assets/css/` und in `params.extraCSS`; `themes/` und `static/kit/` nie ändern.

## Kit in einer App aktualisieren

```bash
node tools/sync.mjs ../movies
```

Ersetzt `kit/` und `web/kit/` und schreibt `kit.lock.json`. Wurde die Kopie in der App geändert, bricht der Befehl ab.

## Kit ändern

1. Hier ändern, nie in der Kopie einer App.
2. `node --test tools/check.test.mjs`, in `demo/` `npm test` und in `rust/` `cargo test --all-features`.
3. Version in `VERSION` und `rust/Cargo.toml` erhöhen, dann in die Apps einspielen und deren Tests laufen lassen.
