//! Papierkorb, nächtliche Aufgaben, Sicherungen, Import, Abrufe und Bilder.
#![cfg(all(feature = "testing", feature = "fetch", feature = "images"))]
use std::{
    collections::HashSet,
    sync::{atomic::{AtomicUsize, Ordering}, Arc},
    time::Duration,
};

use axum::{body::Body, http::Request, routing::get, Json, Router};
use bauhaus_kit::{
    app, backup::check_backup, csv_download, fetch::ApiRequest, import_routes, testing, trash_routes, AppError, AppResult, CurrentUser, Fetcher,
    Images, ImportFile, Importer, Kit, Nightly, TrashKind,
};
use chrono::{NaiveDate, NaiveTime};
use serde_json::{json, Value};
use sqlx::SqliteConnection;

#[derive(rust_embed::RustEmbed)]
#[folder = "tests/web"]
struct Web;

static M4: sqlx::migrate::Migrator = sqlx::migrate!("tests/m4");
static TRASH: &[TrashKind] = &[TrashKind { key: "film", label: "Film", table: "films", title: "title" }];

async fn setup(name: &'static str) -> (Kit, Router) {
    let kit = Kit::init(testing::config(name), &M4).await.unwrap();
    let api = trash_routes(kit.clone(), TRASH)
        .merge(import_routes(kit.clone(), Films))
        .merge(bauhaus_kit::account_routes(kit.clone(), "1"))
        .merge(Nightly::new(kit.clone()).trash(TRASH).routes())
        .route("/me2", get(|u: CurrentUser| async move { Json(u.id) }));
    let router = app::<Web>(&kit, api);
    // Beide Nutzer anlegen: alice ist 1, bob ist 2.
    for user in ["alice", "bob"] {
        testing::call(&router, user, "GET", "/api/me2", None).await;
    }
    (kit, router)
}

async fn film(kit: &Kit, user: i64, title: &str, deleted_days_ago: Option<i64>) -> i64 {
    sqlx::query_scalar(
        "INSERT INTO films (user_id, title, deleted_at)
         VALUES (?1, ?2, CASE WHEN ?3 IS NOT NULL THEN strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-' || ?3 || ' days') END) RETURNING id",
    )
    .bind(user)
    .bind(title)
    .bind(deleted_days_ago)
    .fetch_one(&kit.db)
    .await
    .unwrap()
}

async fn count(kit: &Kit, sql: &'static str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(&kit.db).await.unwrap()
}

#[tokio::test]
async fn papierkorb_zeigt_und_aendert_nur_eigenes() {
    let (kit, app) = setup("papierkorb").await;
    let live = film(&kit, 1, "Lebendig", None).await;
    let old = film(&kit, 1, "Alt", Some(3)).await;
    let new = film(&kit, 1, "Neu", Some(1)).await;
    film(&kit, 2, "Von Bob", Some(1)).await;

    let (_, items) = testing::call(&app, "alice", "GET", "/api/trash", None).await;
    let titles: Vec<_> = items.as_array().unwrap().iter().map(|i| i["title"].as_str().unwrap()).collect();
    assert_eq!(titles, ["Neu", "Alt"]);
    assert_eq!((&items[0]["kind"], &items[0]["label"]), (&json!("film"), &json!("Film")));
    assert!(items[0]["purge_at"].as_str() > items[0]["deleted_at"].as_str());

    for (user, method, path, want) in [
        ("bob", "POST", format!("/api/trash/film/{new}/restore"), 404),
        ("bob", "DELETE", format!("/api/trash/film/{new}"), 404),
        ("alice", "DELETE", format!("/api/trash/film/{live}"), 404), // Nicht im Papierkorb, also nicht endgültig löschbar.
        ("alice", "POST", format!("/api/trash/users/{new}/restore"), 404),
        ("alice", "POST", format!("/api/trash/film/{new}/restore"), 204),
        ("alice", "DELETE", format!("/api/trash/film/{old}"), 204),
    ] {
        assert_eq!(testing::call(&app, user, method, &path, None).await.0, want, "{user} {method} {path}");
    }

    // Inzwischen neu angelegt: klare Meldung statt Fehler 500.
    let twice = film(&kit, 1, "Lebendig", Some(1)).await;
    assert_eq!(testing::call(&app, "alice", "POST", &format!("/api/trash/film/{twice}/restore"), None).await.0, 409);

    assert_eq!(testing::call(&app, "alice", "DELETE", "/api/trash", None).await.0, 204);
    assert_eq!(testing::call(&app, "alice", "GET", "/api/trash", None).await.1, json!([]));
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM films").await, 3, "zwei lebende von alice, einer im Papierkorb von bob");
}

fn at(day: u32, hour: u32, minute: u32) -> chrono::NaiveDateTime {
    NaiveDate::from_ymd_opt(2026, 12, day).unwrap().and_hms_opt(hour, minute, 0).unwrap()
}

#[tokio::test]
async fn nachts_wird_gesichert_und_aufgeraeumt_auch_wenn_eine_aufgabe_scheitert() {
    let (kit, _) = setup("nachts").await;
    let gone = film(&kit, 1, "Lange her", Some(31)).await;
    sqlx::query("INSERT INTO views (film_id) VALUES (?)").bind(gone).execute(&kit.db).await.unwrap();
    film(&kit, 1, "Vor kurzem", Some(29)).await;
    sqlx::query("INSERT INTO kit_cache VALUES ('alt', x'00', unixepoch() - 200 * 86400), ('neu', x'00', unixepoch())").execute(&kit.db).await.unwrap();

    let calls = Arc::new(AtomicUsize::new(0));
    let seen = calls.clone();
    let nightly = Nightly::new(kit.clone())
        .job("Absturz", |_| async { panic!("mit Absicht") })
        .job("Wackelig", move |_| {
            let n = seen.fetch_add(1, Ordering::Relaxed);
            async move { if n == 0 { anyhow::bail!("geheime Einzelheit") } else { Ok(()) } }
        })
        .trash(TRASH);
    let half_past_three = NaiveTime::from_hms_opt(3, 30, 0).unwrap();

    nightly.tick(at(27, 3, 0), half_past_three).await.unwrap();
    assert_eq!(calls.load(Ordering::Relaxed), 0, "noch nicht fällig");
    nightly.tick(at(27, 3, 30), half_past_three).await.unwrap();
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM films").await, 1);
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM views").await, 0);
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM kit_cache").await, 1);

    // Nur Gescheitertes läuft noch einmal, und zwar erst nach 30 Minuten.
    nightly.tick(at(27, 3, 31), half_past_three).await.unwrap();
    assert_eq!(calls.load(Ordering::Relaxed), 1);
    nightly.tick(at(27, 4, 0), half_past_three).await.unwrap();
    nightly.tick(at(27, 4, 30), half_past_three).await.unwrap();
    assert_eq!(calls.load(Ordering::Relaxed), 2);
    assert_eq!(std::fs::read_dir(kit.config.backups_dir()).unwrap().count(), 1, "eine Sicherung am Tag");
    assert_eq!(count(&kit, "SELECT attempts FROM kit_jobs WHERE name = 'Absturz'").await, 3);
    nightly.tick(at(28, 3, 30), half_past_three).await.unwrap();
    assert_eq!(count(&kit, "SELECT attempts FROM kit_jobs WHERE name = 'Absturz'").await, 1);

    let app = app::<Web>(&kit, nightly.routes());
    assert_eq!(testing::call(&app, "alice", "GET", "/api/admin/jobs", None).await.0, 403);
    let (_, state) = testing::call(&app, "admin", "GET", "/api/admin/jobs", None).await;
    let failed: Vec<_> = state["jobs"].as_array().unwrap().iter().filter(|j| j["failed"] == true).map(|j| j["name"].as_str().unwrap()).collect();
    assert_eq!(failed, ["Absturz"]);
}

#[tokio::test]
async fn sicherungen_sind_geprueft_begrenzt_und_nur_fuer_den_admin() {
    let (kit, app) = setup("sicherung").await;
    film(&kit, 1, "Heat", None).await;
    for (method, path) in [("POST", "/api/admin/backups"), ("GET", "/api/admin/backups/x.sqlite"), ("POST", "/api/admin/jobs/run")] {
        assert_eq!(testing::call(&app, "alice", method, path, None).await.0, 403);
    }
    for _ in 0..5 {
        assert_eq!(testing::call(&app, "admin", "POST", "/api/admin/backups", None).await.0, 201);
    }
    let (_, files) = testing::call(&app, "admin", "GET", "/api/admin/backups", None).await;
    let names: Vec<_> = files.as_array().unwrap().iter().map(|f| f["name"].as_str().unwrap().to_string()).collect();
    assert_eq!(names.len(), 3);

    // Die Kopie lässt sich öffnen und enthält die Daten.
    let file = kit.config.backups_dir().join(&names[0]);
    check_backup(&file).await.unwrap();
    let copy = sqlx::SqlitePool::connect(&format!("sqlite://{}", file.display())).await.unwrap();
    assert_eq!(sqlx::query_scalar::<_, String>("SELECT title FROM films").fetch_one(&copy).await.unwrap(), "Heat");
    copy.close().await;

    let (status, _) = testing::call(&app, "admin", "GET", &format!("/api/admin/backups/{}", names[0]), None).await;
    assert_eq!(status, 200);
    for outside in ["..%2Fsicherung.sqlite", "%2Fetc%2Fpasswd", "gibt-es-nicht.sqlite"] {
        assert_eq!(testing::call(&app, "admin", "GET", &format!("/api/admin/backups/{outside}"), None).await.0, 404, "{outside}");
    }

    // Beschädigt: in der Mitte überschrieben.
    let mut bytes = std::fs::read(&file).unwrap();
    let middle = bytes.len() / 2;
    bytes[4096..middle.max(12_288)].fill(0xAA);
    let broken = kit.config.data_dir.join("kaputt.sqlite");
    std::fs::write(&broken, bytes).unwrap();
    assert!(check_backup(&broken).await.is_err());
}

#[derive(Clone)]
struct Films;

impl Importer for Films {
    type Item = String;

    fn parse(&self, file: &ImportFile) -> AppResult<Vec<Result<String, String>>> {
        let table = file.csv()?;
        let title = table.require(&["Titel", "Title"])?;
        Ok(table.rows.iter().map(|r| r.get(Some(title)).map(str::to_string).ok_or_else(|| "Der Titel fehlt.".into())).collect())
    }
    fn describe(&self, item: &String) -> (String, String) {
        (item.clone(), String::new())
    }
    fn key(&self, item: &String) -> String {
        item.to_lowercase()
    }
    async fn existing(&self, db: &mut SqliteConnection, user: &CurrentUser) -> AppResult<HashSet<String>> {
        let rows: Vec<String> = sqlx::query_scalar("SELECT title FROM films WHERE user_id = ? AND deleted_at IS NULL").bind(user.id).fetch_all(db).await?;
        Ok(rows.iter().map(|t| t.to_lowercase()).collect())
    }
    async fn insert(&self, db: &mut SqliteConnection, user: &CurrentUser, item: &String) -> AppResult<()> {
        if item == "Unmöglich" {
            return Err(AppError::bad("Das geht nicht."));
        }
        sqlx::query("INSERT INTO films (user_id, title) VALUES (?, ?)").bind(user.id).bind(item).execute(db).await?;
        Ok(())
    }
}

async fn upload(app: &Router, user: &str, path: &str, body: impl Into<Body>) -> (u16, Value) {
    let req = Request::builder().method("POST").uri(path).header("remote-user", user).body(body.into()).unwrap();
    testing::send(app, req, "127.0.0.1").await
}

#[tokio::test]
async fn import_zeigt_vorher_was_ankommt_und_uebernimmt_ganz_oder_gar_nicht() {
    let (kit, app) = setup("import").await;
    film(&kit, 1, "Heat", None).await;
    film(&kit, 2, "Alien", None).await;
    let csv = "Title,Year\nHEAT,1995\nAlien,1979\n,1999\nalien,1979\n";

    let (status, preview) = upload(&app, "alice", "/api/import/preview", csv).await;
    assert_eq!((status, &preview["counts"]), (200, &json!({ "new": 1, "duplicate": 2, "error": 1 })));
    assert_eq!(preview["rows"][0], json!({ "row": 3, "status": "error", "title": "Zeile 3", "detail": "Der Titel fehlt." }));
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM films WHERE user_id = 1").await, 1, "die Vorschau ändert nichts");

    assert_eq!(upload(&app, "alice", "/api/import", csv).await.1["added"], 1);
    assert_eq!(upload(&app, "alice", "/api/import", csv).await.1["added"], 0, "zweimal ist wie einmal");
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM films WHERE user_id = 2").await, 1);

    assert_eq!(upload(&app, "alice", "/api/import", "Titel\nErster\nUnmöglich\n").await.0, 400);
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM films WHERE title = 'Erster'").await, 0);

    for bad in ["", "Titel\n", "Name\nHeat\n"] {
        let (status, body) = upload(&app, "alice", "/api/import/preview", bad).await;
        assert_eq!(status, 400, "{bad:?}");
        assert!(body["message"].is_string());
    }
    // Axum lässt sonst nur 2 MB durch.
    let long = format!("Titel\n{}\n", "x".repeat(3 * 1024 * 1024));
    assert_eq!(upload(&app, "alice", "/api/import/preview", long).await.0, 200);
    assert_eq!(upload(&app, "alice", "/api/import/preview", vec![b'x'; 11 * 1024 * 1024]).await.0, 413);
}

#[tokio::test]
async fn export_oeffnet_sich_in_excel() {
    let resp = csv_download("Meine Filme", &["Titel", "Jahr"], [vec!["Müller; \"Teil\"".into(), "1999".into()], vec!["=1+1".into(), "-3".into()]]).unwrap();
    let name = resp.headers()["content-disposition"].to_str().unwrap().to_string();
    assert!(name.starts_with("attachment; filename=\"Meine_Filme-20") && name.ends_with(".csv\""), "{name}");
    let body = axum::body::to_bytes(resp.into_body(), 10_000).await.unwrap();
    assert_eq!(std::str::from_utf8(&body).unwrap(), "\u{feff}Titel;Jahr\n\"Müller; \"\"Teil\"\"\";1999\n'=1+1;-3\n");
}

/// Nachgebauter Dienst: zählt Anfragen und lässt sich ausschalten.
async fn service() -> (String, Arc<AtomicUsize>, tokio::task::JoinHandle<()>) {
    let hits = Arc::new(AtomicUsize::new(0));
    let seen = hits.clone();
    let router = Router::new()
        .route("/film", get(move |h: axum::http::HeaderMap| {
            let n = seen.fetch_add(1, Ordering::Relaxed) + 1;
            async move { Json(json!({ "n": n, "auth": h.get("authorization").map(|v| v.to_str().unwrap().to_string()) })) }
        }))
        .route("/kaputt", get(|| async { "kein JSON" }))
        .route("/viel", get(|| async { vec![0u8; 5000] }));
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    (url, hits, server)
}

#[tokio::test]
async fn abrufe_werden_gemerkt_und_ueberleben_einen_ausfall() {
    let (kit, _) = setup("abrufe").await;
    let (base, hits, server) = service().await;
    let net = Fetcher::for_tests(&kit).unwrap();
    let url = format!("{base}/film");
    let ask = |age: u64| {
        let (net, url) = (net.clone(), url.clone());
        async move { net.json::<Value>(ApiRequest { key: "film/1", url: &url, bearer: Some("geheim"), max_age: Duration::from_secs(age) }).await }
    };
    assert_eq!(ask(60).await.unwrap(), json!({ "n": 1, "auth": "Bearer geheim" }));
    assert_eq!(ask(60).await.unwrap()["n"], 1);
    assert_eq!(hits.load(Ordering::Relaxed), 1, "der zweite Abruf kommt aus dem Zwischenspeicher");
    assert_eq!(ask(0).await.unwrap()["n"], 2);

    let broken = ApiRequest { key: "kaputt", url: &format!("{base}/kaputt"), bearer: None, max_age: Duration::ZERO };
    assert!(matches!(net.json::<Value>(broken).await, Err(AppError::Upstream(_))));
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM kit_cache WHERE key = 'kaputt'").await, 0);
    assert!(matches!(net.bytes(&format!("{base}/fehlt"), 10).await, Err(AppError::NotFound)));
    assert!(matches!(net.bytes(&format!("{base}/viel"), 4999).await, Err(AppError::BadRequest(_))));
    assert_eq!(net.bytes(&format!("{base}/viel"), 5000).await.unwrap().len(), 5000);

    server.abort();
    let _ = server.await;
    assert_eq!(ask(0).await.unwrap()["n"], 2, "ausgefallen: letzte bekannte Antwort");
    // Im echten Betrieb kommt niemand an Adressen im eigenen Netz.
    assert!(matches!(Fetcher::new(&kit).unwrap().bytes(&url, 10).await, Err(AppError::BadRequest(_))));
}

fn png(w: u32, h: u32, pixel: [u8; 4]) -> Vec<u8> {
    let mut out = std::io::Cursor::new(Vec::new());
    image::RgbaImage::from_pixel(w, h, image::Rgba(pixel)).write_to(&mut out, image::ImageFormat::Png).unwrap();
    out.into_inner()
}

#[tokio::test]
async fn bilder_werden_neu_erzeugt_verkleinert_und_aufgeraeumt() {
    let (kit, _) = setup("bilder").await;
    let images = Images::new(&kit.config, "poster").unwrap();
    let id = images.store(png(2000, 3000, [200, 0, 0, 255])).await.unwrap();
    assert_eq!(images.store(png(2000, 3000, [200, 0, 0, 255])).await.unwrap(), id);

    for (thumb, size) in [(false, (900, 1350)), (true, (360, 540))] {
        let resp = images.serve(&id, thumb).await.unwrap();
        assert_eq!(resp.headers()["content-type"], "image/jpeg");
        let body = axum::body::to_bytes(resp.into_body(), 1_000_000).await.unwrap();
        let img = image::load_from_memory(&body).unwrap();
        assert_eq!((img.width(), img.height()), size);
    }
    // Durchsichtig wird weiß, nicht schwarz.
    let clear = images.store(png(50, 50, [0, 0, 0, 0])).await.unwrap();
    let body = axum::body::to_bytes(images.serve(&clear, false).await.unwrap().into_body(), 1_000_000).await.unwrap();
    assert!(image::load_from_memory(&body).unwrap().to_rgb8().pixels().all(|p| p.0.iter().all(|c| *c > 250)));

    for bad in [b"<svg xmlns='http://www.w3.org/2000/svg'/>".to_vec(), png(39, 100, [0, 0, 0, 255]), png(6000, 5000, [0, 0, 0, 255]), Vec::new()] {
        assert!(matches!(images.store(bad).await, Err(AppError::BadRequest(_))));
    }
    for id in ["../bilder", "", "ABCDEFABCDEFABCDEFABCDEFABCDEFAB", "0123456789abcdef0123456789abcdef"] {
        assert!(matches!(images.serve(id, false).await, Err(AppError::NotFound)), "{id}");
    }

    // Unbenutztes bleibt einen Tag, Benutztes immer.
    let used = HashSet::from([id.clone()]);
    assert_eq!(images.sweep(&used).await.unwrap(), 0);
    let old = std::time::SystemTime::now() - Duration::from_secs(2 * 86_400);
    for entry in std::fs::read_dir(kit.config.data_dir.join("poster")).unwrap() {
        std::fs::File::options().write(true).open(entry.unwrap().path()).unwrap().set_modified(old).unwrap();
    }
    assert_eq!(images.sweep(&used).await.unwrap(), 2);
    assert!(images.serve(&id, true).await.is_ok());
    assert!(images.serve(&clear, false).await.is_err());
}

/// JPEG mit EXIF-Angabe „um 90 Grad gedreht“, wie von einer Handykamera.
#[tokio::test]
async fn gedrehte_fotos_stehen_richtig() {
    let (kit, _) = setup("drehung").await;
    let mut jpg = Vec::new();
    image::codecs::jpeg::JpegEncoder::new(&mut jpg).encode_image(&image::RgbImage::new(200, 100)).unwrap();
    let exif = b"\xFF\xE1\x00\x22Exif\0\0MM\0\x2A\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0";
    jpg.splice(2..2, exif.iter().copied());
    let images = Images::new(&kit.config, "foto").unwrap();
    let id = images.store(jpg).await.unwrap();
    let body = axum::body::to_bytes(images.serve(&id, false).await.unwrap().into_body(), 1_000_000).await.unwrap();
    let img = image::load_from_memory(&body).unwrap();
    assert_eq!((img.width(), img.height()), (100, 200));
    assert!(!body.windows(4).any(|w| w == b"Exif"));
}
