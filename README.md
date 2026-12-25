# Bauhaus-Kit

Gemeinsame Grundlage für selbst gehostete Apps im Stil der Bibliothek: feste Werte, Bausteine, Server-Grundlage und automatische Prüfung.

| Ordner | Inhalt |
| --- | --- |
| `RULES.md` | Feste Werte und Regeln, zuerst lesen |
| `web/` | Tokens, Styles, Schriften, Dialog, Router, Theme, Sterne, Service Worker |
| `rust/` | Anmeldung über Authelia, SQLite mit Sicherung vor Updates, Fehler, Web-Dateien |
| `tools/` | App anlegen, Kit einspielen, Regeln prüfen |
| `template/` | Kleine lauffähige App als Startpunkt |
| `hugo/` | Hugo-Theme für statische Seiten (Start- und Infoseiten) mit Beispiel |
| `docs/DESIGN.md` | Ausführliche Designsprache mit Seitenmustern |

## Neue App

```bash
node tools/new-app.mjs ../movies movies "Filme"
cd ../movies && cargo test
AUTH_MODE=none DATA_DIR=./data cargo run     # http://127.0.0.1:8080
```

Der Ordner darf ein frisch geklontes, leeres Repo sein.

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
2. `node --test tools/check.test.mjs` und in `rust/` `cargo test --features testing`.
3. Version in `VERSION` und `rust/Cargo.toml` erhöhen, dann in die Apps einspielen und deren Tests laufen lassen.
