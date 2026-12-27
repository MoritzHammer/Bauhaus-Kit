#![cfg(feature = "testing")]
use axum::{body::Body, http::Request, routing::{get, post}, Json, Router};
use bauhaus_kit::{app, begin_write, testing, CurrentUser, Kit};
use serde_json::{json, Value};

#[derive(rust_embed::RustEmbed)]
#[folder = "tests/web"]
struct Web;

static M1: sqlx::migrate::Migrator = sqlx::migrate!("tests/m1");
static M2: sqlx::migrate::Migrator = sqlx::migrate!("tests/m2");

async fn setup(name: &'static str) -> (Kit, Router) {
    let kit = Kit::init(testing::config(name), &M1).await.unwrap();
    let api = Router::new()
        .route("/me", get(|u: CurrentUser| async move { Json(json!({ "id": u.id, "name": u.username })) }))
        .route("/do", post(|_: CurrentUser| async { Json(json!({ "ok": true })) }));
    let router = app::<Web>(&kit, api);
    (kit, router)
}

fn req(method: &str, path: &str, headers: &[(&str, &str)]) -> Request<Body> {
    let mut b = Request::builder().method(method).uri(path);
    for (k, v) in headers {
        b = b.header(*k, *v);
    }
    b.body(Body::empty()).unwrap()
}

#[tokio::test]
async fn anmeldung_nur_ueber_den_proxy() {
    let (_, app) = setup("auth").await;
    let alice = [("remote-user", "alice")];
    assert_eq!(testing::send(&app, req("GET", "/api/me", &alice), "127.0.0.1").await.0, 200);
    assert_eq!(testing::send(&app, req("GET", "/api/me", &[]), "127.0.0.1").await.0, 401);
    let spoof = [("remote-user", "alice"), ("x-forwarded-for", "127.0.0.1")];
    assert_eq!(testing::send(&app, req("GET", "/api/me", &spoof), "203.0.113.9").await.0, 403);
    // Auch unbekannte API-Pfade liegen hinter der Anmeldung.
    assert_eq!(testing::send(&app, req("GET", "/api/nichts", &[]), "127.0.0.1").await.0, 401);
    assert_eq!(testing::send(&app, req("GET", "/api/nichts", &alice), "127.0.0.1").await.0, 404);
}

#[tokio::test]
async fn nutzer_bekommen_eigene_ids() {
    let (_, app) = setup("ids").await;
    let (_, a) = testing::call(&app, "alice", "GET", "/api/me", None).await;
    let (_, b) = testing::call(&app, "bob", "GET", "/api/me", None).await;
    let (_, again) = testing::call(&app, "alice", "GET", "/api/me", None).await;
    assert_ne!(a["id"], b["id"]);
    assert_eq!(a, again);
}

#[tokio::test]
async fn fremde_seiten_duerfen_nicht_schreiben() {
    let (_, app) = setup("csrf").await;
    let user = ("remote-user", "alice");
    let host = ("host", "film.example.org");
    for (extra, want) in [
        (vec![], 200),
        (vec![("origin", "https://film.example.org"), ("sec-fetch-site", "same-origin")], 200),
        (vec![("origin", "https://boese.example")], 403),
        (vec![("origin", "null")], 403),
        (vec![("sec-fetch-site", "cross-site")], 403),
        (vec![("sec-fetch-site", "same-site")], 403),
    ] {
        let mut h = vec![user, host];
        h.extend(extra.clone());
        assert_eq!(testing::send(&app, req("POST", "/api/do", &h), "127.0.0.1").await.0, want, "{extra:?}");
    }
}

#[tokio::test]
async fn paralleles_lesen_und_schreiben_scheitert_nicht() {
    let (kit, _) = setup("locks").await;
    sqlx::query("INSERT INTO things (id, n) VALUES (1, 0)").execute(&kit.db).await.unwrap();
    let jobs: Vec<_> = (0..40)
        .map(|_| {
            let db = kit.db.clone();
            tokio::spawn(async move {
                let mut tx = begin_write(&db).await?;
                let n: i64 = sqlx::query_scalar("SELECT n FROM things WHERE id = 1").fetch_one(&mut *tx).await?;
                sqlx::query("UPDATE things SET n = ? WHERE id = 1").bind(n + 1).execute(&mut *tx).await?;
                tx.commit().await
            })
        })
        .collect();
    for job in jobs {
        job.await.unwrap().unwrap();
    }
    let n: i64 = sqlx::query_scalar("SELECT n FROM things").fetch_one(&kit.db).await.unwrap();
    assert_eq!(n, 40);
}

#[tokio::test]
async fn vor_einer_migration_entsteht_eine_lesbare_sicherung() {
    let cfg = testing::config("backup");
    let dir = cfg.backups_dir();
    let count = || std::fs::read_dir(&dir).unwrap().count();

    let kit = Kit::init(cfg.clone(), &M1).await.unwrap();
    sqlx::query("INSERT INTO things (n) VALUES (7)").execute(&kit.db).await.unwrap();
    kit.db.close().await;
    assert_eq!(count(), 0, "neue Datenbank braucht keine Sicherung");

    Kit::init(cfg.clone(), &M2).await.unwrap().db.close().await;
    assert_eq!(count(), 1);
    Kit::init(cfg, &M2).await.unwrap().db.close().await;
    assert_eq!(count(), 1, "ohne neue Migration keine weitere Sicherung");

    let file = std::fs::read_dir(&dir).unwrap().next().unwrap().unwrap().path();
    let old = sqlx::SqlitePool::connect(&format!("sqlite://{}", file.display())).await.unwrap();
    let n: i64 = sqlx::query_scalar("SELECT n FROM things").fetch_one(&old).await.unwrap();
    assert_eq!(n, 7);
}

#[tokio::test]
async fn web_dateien_und_service_worker() {
    use tower::ServiceExt as _;
    let (_, app) = setup("web").await;
    let get = |path: &'static str, etag: Option<String>| {
        let app = app.clone();
        async move {
            let mut b = Request::builder().uri(path);
            if let Some(e) = etag {
                b = b.header("if-none-match", e);
            }
            app.oneshot(b.body(Body::empty()).unwrap()).await.unwrap()
        }
    };
    let js = get("/app.js", None).await;
    assert_eq!(js.headers()["cache-control"], "no-cache");
    assert!(js.headers()["content-security-policy"].to_str().unwrap().contains("default-src 'self'"));
    let etag = js.headers()["etag"].to_str().unwrap().to_string();
    assert_eq!(get("/app.js", Some(format!("W/{etag}"))).await.status(), 304);
    assert_eq!(get("/fehlt.js", None).await.status(), 404);

    let sw = get("/sw.js", None).await;
    let text = String::from_utf8(axum::body::to_bytes(sw.into_body(), 10_000).await.unwrap().to_vec()).unwrap();
    assert!(!text.contains("__KIT_"), "{text}");
    let version = text.split('\'').nth(1).unwrap();
    assert!(text.contains(&format!(r#"["/","/app.js?v={version}","/teil.js?v={version}"]"#)), "{text}");

    // Ein Proxy darf sich .js und .css merken: Jede Adresse trägt die Version, auch in import.
    let body = |resp: axum::response::Response| async { String::from_utf8(axum::body::to_bytes(resp.into_body(), 10_000).await.unwrap().to_vec()).unwrap() };
    let page = get("/", None).await;
    assert_eq!(page.headers()["etag"].to_str().unwrap(), format!("\"{version}\""));
    assert!(body(page).await.contains(&format!(r#"src="/app.js?v={version}""#)));
    assert!(body(get("/app.js?v=alt", None).await).await.contains(&format!("'./teil.js?v={version}'")));
}

#[tokio::test]
async fn health_ohne_anmeldung() {
    let (_, app) = setup("health").await;
    let (status, body): (u16, Value) = testing::send(&app, req("GET", "/health", &[]), "203.0.113.9").await;
    assert_eq!((status, body["status"].as_str()), (200, Some("ok")));
}

static M3: sqlx::migrate::Migrator = sqlx::migrate!("tests/m3");

#[tokio::test]
async fn bestandsapp_legt_users_selbst_an() {
    let mut config = testing::config("bestand");
    config.own_users_table = true;
    let kit = Kit::init(config, &M3).await.unwrap();
    let api = Router::new().route("/me", get(|u: CurrentUser| async move { Json(json!({ "id": u.id })) }));
    let app = app::<Web>(&kit, api);
    let (status, body) = testing::call(&app, "alice", "GET", "/api/me", None).await;
    assert_eq!(status, 200);
    assert!(body["id"].as_i64().is_some());
    // Die Spalte der App ist da, das Kit hat die Tabelle nicht vorher angelegt.
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM pragma_table_info('users') WHERE name = 'email'").fetch_one(&kit.db).await.unwrap();
    assert_eq!(n, 1);
}

#[tokio::test]
async fn konto_und_verwaltung() {
    let kit = Kit::init(testing::config("konto"), &M1).await.unwrap();
    std::fs::write(kit.config.backups_dir().join("vor-update-1.sqlite"), "abc").unwrap();
    let app = app::<Web>(&kit, bauhaus_kit::account_routes(kit.clone(), "1.2.3"));

    let (_, me) = testing::call(&app, "alice", "GET", "/api/me", None).await;
    assert_eq!((&me["username"], &me["is_admin"], &me["version"]), (&json!("alice"), &json!(false), &json!("1.2.3")));
    assert_eq!(testing::call(&app, "alice", "GET", "/api/admin/backups", None).await.0, 403);

    let (_, admin) = testing::call(&app, "Admin", "GET", "/api/me", None).await;
    assert_eq!(admin["is_admin"], true);
    let (status, files) = testing::call(&app, "admin", "GET", "/api/admin/backups", None).await;
    assert_eq!(status, 200);
    assert_eq!((&files[0]["name"], &files[0]["bytes"]), (&json!("vor-update-1.sqlite"), &json!(3)));
    assert!(files[0]["created_at"].is_string());

    // Ohne ADMIN_USER ist niemand Admin, auch kein leerer Name.
    let mut cfg = testing::config("ohne-admin");
    cfg.admin_user = " ".into();
    assert!(!cfg.is_admin("alice") && !cfg.is_admin("") && !cfg.is_admin(" "));
}
