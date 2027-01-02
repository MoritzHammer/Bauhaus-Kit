# Bauhaus-Kit

Gemeinsame Grundlage für selbst gehostete Apps im Stil der Bibliothek: feste Werte, Bausteine, Server-Grundlage und automatische Prüfung.

| Ordner | Inhalt |
| --- | --- |
| `RULES.md` | Feste Werte und Regeln, zuerst lesen |
| `web/` | Tokens, Styles, Schriften, Dialog, Router, Theme, Sterne, Service Worker, dazu Bunt, Hintergründe, Seitenleiste und Reader |
| `rust/` | Anmeldung über Authelia, SQLite mit geprüften Sicherungen, nächtliche Aufgaben, Import und Export, Papierkorb, sichere Abrufe, Bilder, Benachrichtigungen, Zugangsschlüssel, Verschlüsselung, Fehler, Web-Dateien |
| `tools/` | App anlegen, Kit einspielen, Regeln prüfen |
| `template/` | Kleine lauffähige App als Startpunkt |
| `demo/` | Alle Bausteine zum Ansehen: `node demo/server.mjs`, dann http://127.0.0.1:4180 |
| `hugo/` | Hugo-Theme für statische Seiten (Start- und Infoseiten) mit Beispiel |
| `docs/ARCHITEKTUR.md` | Grundentscheidungen für Aufbau, Sicherheit, Daten und Auslieferung, kommt mit in jede App |
| `docs/DESIGN.md` | Haltung und Muster für ganze Seiten |

## Neue App

```bash
node tools/new-app.mjs ../movies movies "Filme"
cd ../movies && cargo test
AUTH_MODE=none DATA_DIR=./data cargo run     # http://127.0.0.1:8080
```

Der Ordner darf ein frisch geklontes, leeres Repo sein.

## Bausteine nach Bedarf

Die Vorlage bringt Bunt, Hintergründe, Einstellungen, Mehr, Suche, Tastenbefehle, Import, Export, Papierkorb, nächtliche Aufgaben, Einrichtung mit Tour, Warteschlange für offline, Zugangsschlüssel, App-Sperre und Konto löschen mit. Seitenleiste, Reader, Diagramme und Benachrichtigungen bindet eine App nur ein, wenn sie sie braucht. `demo/index.html` und `demo/demo.js` zeigen alles im Einsatz.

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
| Einrichtung und Tour | `guide.css` | nach `startRouter`: `initSetup({ steps, tour })`, dazu `setupBlock()` unter Hilfe | nichts |
| Offline eintragen | keiner | `initOutbox()`, dann `sendOrKeep('POST', url, body, { label })` statt `api.post`, Wartendes mit `pending(url)` zeigen und bei `kit:outbox` neu zeichnen | nichts |
| Langer Druck, Vibration | schon in `components.css` | `onLongPress(root, (el) => …, { signal })`, `openActions`, `haptic('success')`, dazu `hapticsBlock()` unter Darstellung | Klasse `pressable` am Element |
| App-Sperre | schon in `shell.css` | läuft in `initShell()`, dazu `lockBlock()` unter Konto | nichts |
| Doppeltipp auf die Lupe | keiner | läuft in `initShell()` | Link auf `#/suche`, in der Ansicht ein `input type="search"` |
| Startbild am iPhone | keiner | läuft in `initShell()` | `<link rel="apple-touch-icon">` |
| Zugangsschlüssel | `settings.css` | `keysBlock()` unter Konto | nichts |
| Benachrichtigungen | `settings.css` | `initNotify()`, dazu `more: [notifyPage()]` in `settingsRoutes` | in `sw.js` `push: true` |
| Konto löschen | keiner | `deleteAccountBlock()` als letzter Block unter Konto | nichts |
| Impressum und Datenschutz | schon in `components.css` | `legalBlock()` unter Hilfe, siehe „Impressum und Datenschutz“ | Seiten ohne Anmeldung: `<footer class="wrap legal-links">` mit beiden Links |
| Formen | schon in `components.css` | `emptyState({ title, text, action })` für leere Seiten, `posterShapes(titel)` in `.poster` für fehlende Bilder, `shapes(text, { cols, rows })` für beides selbst gebaut | nichts |
| Regal | `shelf.css` | `mountShelf(root, { title, owner, mark, unit, nouns, look, order, review, items }, { signal, sort, onSort })`: Bücher als Buchrücken, Breite nach `size`, mit `look: 'dvd'` Filme als DVD-Hüllen. Farbe nach `tone` des Covers, Gelb nur als Zeichen bei `rating` 10. Sortieren ist dabei, `order` benennt die mitgelieferte Reihenfolge. Mit `review` steht ein Jahresrückblick darunter, der braucht `charts.css` | nichts |
| Regale teilen | `shelf.css` | `sharesView({ groups, nouns })` als Ansicht für `/teilen`, siehe unten | nichts |
| Regal als Poster | `shelf.css` | in `sharesView` schon dabei („Als Poster“), sonst `openPoster(daten)` aus `shelf-poster.js` mit denselben Daten wie `mountShelf`: PDF in 300 dpi oder Bild, DIN A4 bis A1, Rahmengrößen und eigene Maße, dazu 9:16 für Storys | nichts |
| Regal im Zeitraffer | `shelf.css` | in `sharesView` und auf der öffentlichen Seite schon dabei, sonst `openFilm(daten)` aus `shelf-film.js`: füllt das Regal Werk für Werk, auch als Video (MP4 in Chrome und Safari, WebM in Firefox) | nichts |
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
| Impressum und Datenschutz | `Legal::new(&kit, include_str!("legal.json"))?`, dann `.merge(legal.routes())` und `Ext::open(legal.links())` | `src/legal.json`, `legalBlock()`, `LEGAL_…` |
| Zugangsschlüssel | `Ext::new(kit).scope("lesen", "Filme lesen", routen)`, `.merge(ext.routes())`, dann `app_with_ext` statt `app` | `keysBlock()`, Ausnahme für `/ext` am Proxy |
| Benachrichtigungen | Feature `notify`, siehe unten | `notifyPage()`, `PUBLIC_URL` |
| Regale teilen | `Shares::new(kit, \|kit, user_id, what\| async move { … })`, siehe unten | `sharesView`, Ausnahmen für `/ext` und `/kit` am Proxy |
| Passwörter verschlüsseln | `kit.secrets.seal("caldav/7", klartext)` und `open` mit demselben Zweck, darin die Nummer des Nutzers | `SECRET_KEY` oder `secret.key` |
| Dienste im Heimnetz | `Fetcher::send(Call { … })` erreicht zusätzlich die Adressen aus `LAN_SERVICES` | Feature `fetch` |
| Grenze für Anfragen | `kit.limiter.hit(GRENZE, absender)` mit einer eigenen `Limit` | nichts |
| Konto löschen | `delete_account_routes(kit, \|kit, user\| async move { … })`, die Funktion räumt auf, was nicht in der Datenbank liegt | `deleteAccountBlock()`, jede Tabelle mit `ON DELETE CASCADE` |
| Bilder | Feature `images`, `Images::new(&kit.config, "poster")`, dann `store`, `serve` und nachts `sweep` | `DefaultBodyLimit::max(images::MAX_BYTES)` am Upload |

Die Features `fetch`, `images` und `notify` stehen in `Cargo.toml` der App: `bauhaus-kit = { path = "kit/rust", features = ["fetch", "images"] }`. Wer sie nicht braucht, baut sie nicht mit.

### Zugang ohne Anmeldung

Kurzbefehle, Home Assistant und die Knöpfe in Benachrichtigungen kommen an Authelia nicht vorbei. Dafür braucht der Proxy genau eine Ausnahme, und zwar für `/ext/`:

```yaml
# Authelia, vor der Regel für die ganze Domain
access_control:
  rules:
    - domain: filme.example.org
      resources: ['^/ext/.*$']
      policy: bypass
```

Alles unter `/ext` prüft die App selbst. Eine Anfrage sieht so aus: `curl -H "Authorization: Bearer <Schlüssel>" https://filme.example.org/ext/entries`. Ohne die Ausnahme läuft die App normal weiter, nur diese Zugänge gehen nicht.

Widgets, die eine Seite einbetten und keine Kopfzeile senden können, gehen damit nicht. Ein Schlüssel in der Adresse stünde in Protokollen und Verläufen.

### Regale öffentlich teilen

Ein Nutzer wählt ein Jahr, eine Liste oder ein Tag aus, sieht die Vorschau und verschickt einen Link. Was sich teilen lässt, legt die App fest. `what` ist ihre eigene Kennung dafür:

```rust
let shares = Shares::new(kit.clone(), |kit, user_id, what| async move {
    let Some(year) = what.strip_prefix("jahr/") else { return Err(AppError::NotFound) };
    let items = films_of_year(&kit.db, user_id, year).await?;   // Vec<ShelfItem>, size in Minuten
    Ok(Shelf { owner: Some("Moritz".into()), title: "Gesehen".into(), mark: Some(year.into()), unit: "Minuten", look: Look::Dvd, nouns: ["Film", "Filme"], items })
});
let ext = Ext::new(kit.clone()).open(shares.links());
let api = api.merge(shares.routes());
```

```js
{ path: '/teilen', tab: 'mehr', title: 'Regale teilen', view: sharesView({
  nouns: ['Film', 'Filme'],
  groups: async ({ signal }) => [{ label: 'Gesehen', items: (await api.get('/api/years', { signal })).map((y) => ({ what: `jahr/${y.year}`, label: String(y.year), count: y.count })) }],
}) }
```

- Die Seite liegt unter `/ext/regal/<Link>`, ist immer aktuell und zeigt nur, was in `Shelf` steht. Zurückgezogen antwortet sie sofort mit 404.
- `load` läuft mit dem Nutzer, dem der Link gehört, und filtert wie jede andere Abfrage nach ihm.
- Bilder müssen ohne Anmeldung erreichbar sein: aus `img_sources` oder über eine eigene Route, die mit `Ext::open` dazukommt.
- Styles und Skripte der Seite liegen unter `/kit/`. Am Proxy braucht es dafür neben `^/ext/.*$` auch `^/kit/.*$` als Ausnahme. Dort liegt nur der öffentliche Code des Kits.
- `tone` je Werk ist die Farbe seines Covers: `bauhaus_kit::tone::of_bytes(&datei)` (Merkmal `images`) liefert sie aus einer kleinen Fassung. Einmal berechnen und speichern, nicht bei jedem Aufruf. Ohne `tone` wählt das Regal selbst.
- `review` nur bei einem Jahr setzen: `Review { months, favorite }`. Dickstes Werk, häufigster Name und Bestbewertetes ergeben sich im Browser.
- Besucher können etwas empfehlen, ohne sich anzumelden. Neue Links nehmen Empfehlungen an, der Nutzer schaltet das in der Vorschau ab. Sie stehen unter „Regale teilen“, `tipHref(tip)` gibt dort einen Knopf „Suchen“ dazu.
- Eine App mit eigenem Server liefert dieselben Daten unter `<Seite>/daten` und gibt `sharesView` ihre Endpunkte als `store` mit. Empfehlungen nimmt sie unter `<Seite>/vorschlag` an, wenn die Daten `tips: true` enthalten. HTML, Kopfzeile und Prüfung der Adressen gibt es fertig in `rust/src/share_page.rs`, die Datei kommt ohne andere Crates aus.
- `month` je Werk nur bei einem Jahr setzen. Damit mischen sich zwei Regale nach Monaten, und der Zeitraffer zeigt den Monat.

Zwei Regale auf einer Seite: In der Vorschau trägt der Besitzer den Link eines zweiten ein, auch von einem anderen Server. „Als ein Regal“ mischt Bücher und Filme eines Jahres, „Im Vergleich“ zeigt Gemeinsames, Uneiniges und was jeder allein hat. Der Browser des Besuchers holt das zweite Regal, deshalb muss dessen `/daten` ohne Anmeldung erreichbar sein und `Access-Control-Allow-Origin: *` tragen. Das macht `share.rs` ab 0.17 selbst.

Wunschregal: Enthalten die Daten `gifts: true`, können Besucher reservieren (`shelf-gifts.js`). Die App liefert dazu unter `<Seite>/geschenke` `GET → { reserved: [id] }`, `POST { id } → { token }` und `DELETE { id, token }`. Wer etwas reserviert, sieht der Besitzer nie, nur die Anzahl.

#### Regal einbetten

Unter `<Seite>/einbetten` steht dasselbe Regal als kleines Element für eine andere Seite. Den Code gibt es in der Vorschau unter „Einbetten“:

```html
<iframe src="https://buecher.example.org/s/r/…/einbetten" title="Gelesen 2026" width="100%" height="300" style="border:0" loading="lazy"></iframe>
```

- `height` frei wählen: Das Regal zeigt so viele Reihen, wie hineinpassen, und lädt alle zehn Minuten nach.
- `?farbe=hell` oder `?farbe=dunkel` legt die Darstellung fest, sonst gilt die des Geräts. `?ordnung=farbe` oder `sterne` sortiert.
- Hat die Zielseite eine Content-Security-Policy, braucht sie dort `frame-src https://buecher.example.org`.
- Setzt der Proxy `X-Frame-Options`, darf das für diese Adresse nicht gelten, sonst bleibt das Feld leer.

### Benachrichtigungen

```rust
static KINDS: &[NoticeKind] = &[NoticeKind { key: "frist", label: "Fristen" }];

let notify = Notify::new(&kit, KINDS)?
    .action("erledigt", |kit, user, id| async move { … })          // Knopf, nach dem Drücken verbraucht
    .every_minute(|notify, now| async move { … });                 // Fälliges suchen und senden
let ext = Ext::new(kit.clone()).open(notify.links());
let api = api.merge(notify.routes()).merge(ext.routes());
notify.clone().spawn();

let notice = Notice::new("frist", "Rückgabe morgen", "Dune").url("/#/film/7").button("Erledigt", "erledigt", "7").once("frist/7/2026-12-28");
notify.send(user_id, notice).await?;
```

`once` verhindert, dass dieselbe Sache zweimal kommt, auch nach einem Neustart. In der Ruhezeit wartet die Meldung bis zum Ende, mit `skip_when_quiet` entfällt sie.

### Impressum und Datenschutz

Das Kit liefert `/ext/impressum` und `/ext/datenschutz` ohne Anmeldung, am Proxy genügt die Ausnahme für `/ext`. Wer der Betreiber ist, steht nur in der `.env`. Was die App tut, steht in `src/legal.json`, daraus entsteht die Datenschutzerklärung:

```json
{
  "public": true,
  "uses": ["shares"],
  "data": [{ "what": "Gesehene Filme mit Datum und Sternen", "why": "Dein Tagebuch", "basis": "vertrag", "keep": "Bis du sie löschst", "tables": ["diary"] }],
  "services": [{ "name": "TMDB", "hosts": ["api.themoviedb.org"], "who": "TMDB Inc.", "where": "USA", "from": "server", "why": "Filmdaten und Plakate", "gets": "Suchbegriff" }],
  "storage": [{ "key": "movies.*", "why": "Gewählte Ansicht" }],
  "links": ["letterboxd.com"],
  "rights": { "export": "Einstellungen, Werkzeuge", "delete": "Einstellungen, Konto" }
}
```

| Feld | Bedeutung |
| --- | --- |
| `public` | Gibt es Seiten ohne Anmeldung? Dann meldet der Server beim Start und unter Hilfe dem Admin, was in der `.env` fehlt |
| `uses` | Bausteine mit eigenen Angaben: `shares` für geteilte Regale, `notify` für Benachrichtigungen |
| `data` | Was gespeichert wird. `basis` ist `vertrag`, `interesse`, `einwilligung` oder `pflicht`, `tables` nennt die Tabellen dazu, `"visitors": true` gilt für Besucher ohne Anmeldung |
| `services` | Wohin Daten gehen. Bei `"from": "browser"` erfährt der Dienst die IP-Adresse, dann gehört in `reason`, warum es nicht über den eigenen Server geht |
| `storage` | Namen in `localStorage`, `sessionStorage` und IndexedDB, `*` am Ende steht für den Rest. Cookies mit `"kind": "cookie"` |
| `links` | Adressen im Code, zu denen nichts übertragen wird, zum Beispiel ein Link zum Antippen |

Was das Kit selbst speichert, ergänzt es. Die Prüfung läuft in `node kit/check.mjs` mit und vergleicht die Datei mit Code und Migrationen. `legalTests(test, expect, { views, guests })` öffnet in den Browser-Tests alle Seiten und bricht ab, wenn eine etwas lädt oder speichert, das nicht beschrieben ist. `guests` sind die Adressen ohne Anmeldung, ohne Schrägstrich am Anfang.

Die Prüfung findet, was fehlt. Ob die Angaben stimmen, weiß nur der Betreiber. Adressen, die erst der Nutzer einträgt (CalDAV, eigener ntfy-Server), sieht sie nicht, die gehören von Hand unter `services`. Eine App ohne dieses Crate bindet `rust/src/legal_page.rs` ein, die Datei braucht nur serde und serde_json.

### Prüfungen für Sicherheit und Startzeit

Eine neue App bringt alles mit. Eine bestehende bekommt mit `tools/sync.mjs` nur `kit/deny.toml` und `kit/start.mjs`, der Rest kommt von Hand dazu:

1. Den Job `sicherheit` aus `template/_github/workflows/ci.yml` in die eigene `ci.yml` übernehmen und `template/_github/dependabot.yml` nach `.github/`.
2. Alle Actions auf Prüfsummen umstellen, sonst meldet zizmor sie.
3. In `tests/e2e/app.spec.mjs` `startTests(test, expect, { ready: (page) => page.locator('…') })` aufrufen. `ready` ist ein Element, das erst da ist, wenn der Inhalt steht.

`startTests` öffnet die App mit 60 ms Wartezeit je Anfrage, einmal ohne Speicher und einmal mit. Die Grenzen stehen in `LIMITS`, eigene gibt man mit `limits: { again: { ms: 1500 } }` an. Dazu spielt es eine neue Version und eine abgelaufene Anmeldung vor. Lehnt der Proxy `/api` dann mit 401 ab, statt umzuleiten, gibt man `apiExpired: 401` an. Es misst auf einem Rechner, nicht auf einem Handy: Es erkennt, ob ein Start langsamer wird, sagt aber nicht, wie lange er am iPhone dauert.

Eine Ausnahme für eine Abhängigkeit steht mit Grund in `rust/deny.toml`.

### Umgebungsvariablen

| Name | Wofür | Ohne Angabe |
| --- | --- | --- |
| `PUBLIC_URL` | Adresse der App, für Links und Knöpfe in ntfy | Meldungen über ntfy ohne Link und Knöpfe |
| `NTFY_URL` | Vorgeschlagener ntfy-Server | `https://ntfy.sh` |
| `LAN_SERVICES` | Erlaubte Dienste im Heimnetz, z. B. `192.168.1.5:5232,ntfy.lan:80` | Nichts im Heimnetz ist erreichbar |
| `LEGAL_NAME`, `LEGAL_ADDRESS`, `LEGAL_EMAIL` | Betreiber im Impressum. Öffentlich lesbar, eine ladungsfähige Anschrift ist Pflicht, ein Postfach genügt nicht | Auf den Seiten fehlt der Betreiber, der Admin sieht einen Hinweis |
| `LEGAL_LOG_DAYS` | Nach wie vielen Tagen der Proxy seine Protokolle löscht, 0 ohne Protokoll | Wie darüber |
| `SECRET_KEY` | Schlüssel für gespeicherte Passwörter, mindestens 32 Zeichen | `/data/secret.key`, entsteht von selbst |

`secret.key` und `push.key` aus `/data` gehören einmal an einen sicheren Ort, getrennt von den Sicherungen. Fehlt `secret.key` nach einem Umzug, lassen sich gespeicherte Passwörter nicht mehr lesen und müssen neu eingegeben werden. Fehlt `push.key`, meldet sich jedes Gerät neu an.

### Von 0.19 auf 0.20

`check.mjs` schlägt an, bis die App ihre Angaben zum Datenschutz hat:

1. `src/legal.json` anlegen, Vorbild ist `template/src/legal.json`. `node kit/check.mjs` nennt, was noch fehlt.
2. `Legal` einbinden wie in `template/src/main.rs`, `legalBlock()` unter Hilfe vor die Version setzen.
3. Eigene Seiten mit `data-guest` bekommen die Links: `<footer class="wrap legal-links"><a href="/ext/impressum">Impressum</a><a href="/ext/datenschutz">Datenschutz</a></footer>`.
4. `legalTests` in `tests/e2e/app.spec.mjs` aufrufen, die vier Zeilen `LEGAL_…` in `docker-compose.yml` und `.env.example` übernehmen.
5. Wer `share_page::html` selbst aufruft, gibt als letztes Argument an, wo die beiden Seiten liegen, zum Beispiel `"/ext"`.

Hugo-Seiten brauchen `content/impressum.md` und `content/datenschutz.md`. Die Links in der Fußzeile setzt das Theme selbst.

### Von 0.18 auf 0.19

Die Designprüfung meldet Icons über 48 px. Schlägt sie an, fehlt dem Icon eine Größe in `app.css`.

### Von 0.17 auf 0.18

`ShelfItem` hat das neue Feld `imprint`: der Aufdruck der DVD-Hülle, z. B. `Some("Serie")`. Mit `None` bleibt es bei „DVD“. Wer `ShelfItem` ohne `..Default::default()` zusammensetzt, ergänzt das Feld.

### Von 0.17.0 auf 0.17.1

Geteilte Regale richten sich nach dem Gerät des Besuchers, auch wenn du in der App Tag oder Nacht gewählt hast. Poster und Zeitraffer beginnen ebenso. Eigene öffentliche Seiten bekommen `<html data-guest>`, mit einem Umschalter auf der Seite `data-guest="wahl"`.

`.modal-body` hält die Ränder jetzt in `--pad` und `--pad-end`, den Abstand zum unteren Rand des iPhones eingeschlossen. Wer `padding` selbst setzt, setzt stattdessen diese Werte. Neu ist `.modal-actions` für Knöpfe, die in langen Dialogen unten stehen bleiben.

### Von 0.16 auf 0.17

- Wer `Shelf` und `ShelfItem` selbst zusammensetzt, ergänzt `order`, `review`, `tone` und `month`, zunächst mit `None`.
- Bindet die App `shelf.css` ein und setzt `review`, braucht ihre `index.html` auch `charts.css`.
- Zwei neue Tabellen (`kit_share_options`, `kit_share_tips`) legt das Kit beim Start an. Bestehende Links nehmen keine Empfehlungen an, bis der Nutzer es einschaltet.
- Die Ansicht „Regale teilen“ lädt jetzt mehr Dateien. Bindet `app.js` sie fest ein, wird der erste Start langsamer. Besser erst beim Öffnen laden: `view: async (ctx) => (await import('./shelves.js')).shelvesView(ctx)`.
- Eigene Styles für `.columns`, `.column-bar` oder `.bar-track` vertragen sich eventuell nicht mit `charts.css`, vorher ansehen.

### Von 0.15 auf 0.16

Nichts zu ändern. In „Regale teilen“ erscheint der Knopf „Als Poster“.

### Von 0.14 auf 0.15

`Shelf` hat das neue Feld `look`: `Look::Dvd` für Filme und Serien, sonst `Look::Book`. Wer `mountShelf` selbst füttert, muss nichts ändern.

### Von 0.13 auf 0.14

Nichts zu ändern. Regal und Teilen sind neu und wirken erst, wenn eine App sie einbindet.

### Von 0.12 auf 0.13

- `check.mjs` verlangt einen Aufruf von `designTests` in `tests/`.
- `designTests` misst neu: höchstens sechs Bildschirme Länge am Handy und keine Badges im oberen Drittel von `.poster`. Handy und Tablet laufen jetzt mit Finger statt Maus.
- `tone: 'red'` in Diagrammen gibt es nicht mehr und führt zu einem Fehler. Ohne Angabe ist alles blau.
- Knöpfe sind am Desktop mit der Maus 36 px hoch. Eigene Styles mit festen 44 px auf `var(--tap)` umstellen.
- Einstellungen zeigen ab 641 px Liste und Seite nebeneinander. Die Seitenleiste startet bis 1200 px zugeklappt, eine gespeicherte Wahl bleibt.
- Bestehende Apps behalten ihr Zeichen. `node tools/mark.mjs <App> "<Titel>"` berechnet eines aus dem Namen.

### Von 0.11 auf 0.12

Die App startet aus dem Speicher statt vom Server. Nach einem Update zeigt das erste Öffnen noch die alte Version, das nächste die neue.

- Der Server liefert die Web-Dateien mit `bauhaus_kit::assets::serve`. Es hängt die Version an jede Adresse, und ohne sie speichert der Service Worker nichts.
- Wer `initShell` nicht nutzt, ruft `initLogin` aus `login.js` auf. Ein eigenes „Neu anmelden“ ruft `login()` auf, denn ein Neuladen kommt aus dem Speicher und erreicht die Anmeldeseite nicht.
- `startTests` verlangt beim Wiederöffnen höchstens 1000 ms und 20 Anfragen.

### Von 0.9 auf 0.10

Nichts zu ändern. Die neuen Prüfungen gelten in einer bestehenden App erst, wenn sie wie oben eingebaut sind.

### Von 0.8 auf 0.9

- In der App mit eigener Tabelle `users` oder eigenem `/me`: `setup` und `tour` in der Antwort ergänzen, sonst erscheint die Einrichtung nie.
- Wer `KitConfig` selbst zusammensetzt, ergänzt `public_url`, `ntfy_url` und `lan_services`.
- Mit `initSetup` sehen auch bestehende Nutzer die Einrichtung, bis sie „Nicht mehr anzeigen“ oder „Fertig“ wählen.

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

In `hugo.toml`: `theme = "bauhaus-kit"`, Menü `[[menus.main]]` (3 bis 5 Einträge ergeben auch die untere Leiste am Handy, `params.icon` wählt das Symbol: home, info, list, mail, link, user, work, target, file, server), optional `[[menus.footer]]`. `content/impressum.md` und `content/datenschutz.md` sind Pflicht und stehen von selbst in der Fußzeile. Mehrsprachig: `[languages.xx.menus]` je Sprache, der Umschalter erscheint von selbst, Texte des Themes liegen in `i18n/` (de, en) und lassen sich in der Seite überschreiben. Menüeinträge mit `url = "#abschnitt"` und `params.section = "abschnitt"` führen zu Ankern und zeigen beim Scrollen den aktuellen Abschnitt (`aria-current="location"`). `[[menus.profile]]` erscheint im Handy-Menü. Kopf: `params.ogImage`, `ogLocale`, `noindex`, `manifest`, `appleTouchIcon`; `params.scrollProgress = true` zeigt Lesefortschritt (Balken oben, Prozent unten rechts). Eigenes gehört in `layouts/partials/head-extra.html`, `body-end.html` oder ein eigenes `logo.html`. Dienst-Raster: `partial "app-grid.html"` mit Liste aus `name`, `url`, `icon` (Dateien `<icon>-light.svg` und `-dark.svg`). Die Startseite liest `links:` im Frontmatter von `content/_index.md` als Linkkarten. Shortcodes: `button`, `hint`. Ein lauffähiges Beispiel (zweisprachig, mit Ankern und App-Raster) liegt in `hugo/example/`. Die Seite muss unter `/` ausgeliefert werden (Schriften liegen unter `/kit/fonts/`). Eigene Styles kommen nach `assets/css/` und in `params.extraCSS`; `themes/` und `static/kit/` nie ändern.

## Kit in einer App aktualisieren

```bash
node tools/sync.mjs ../movies
```

Ersetzt `kit/` und `web/kit/` und schreibt `kit.lock.json`. Wurde die Kopie in der App geändert, bricht der Befehl ab.

## Kit ändern

1. Hier ändern, nie in der Kopie einer App.
2. `node --test tools/check.test.mjs tools/legal.test.mjs`, in `demo/` `npm test` und in `rust/` `cargo test --all-features`.
3. Version in `VERSION` und `rust/Cargo.toml` erhöhen, dann in die Apps einspielen und deren Tests laufen lassen.
