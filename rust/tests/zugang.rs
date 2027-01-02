//! Schlüssel, einmalige Aufträge, Einrichtung, Konto löschen und Benachrichtigungen.
#![cfg(all(feature = "testing", feature = "notify"))]
use std::sync::{atomic::{AtomicUsize, Ordering}, Arc, Mutex};

use axum::{body::{Body, Bytes}, extract::State, http::{HeaderMap, Request, StatusCode}, routing::{get, post}, Json, Router};
use base64ct::{Base64UrlUnpadded, Encoding};
use bauhaus_kit::{
    account_routes, app_with_ext, delete_account_routes, notify::Delivery, testing::{self, call, call_ext}, AppError, CurrentUser, Ext, Fetcher, Kit, Notice, NoticeKind, Notify,
};
use chrono::{NaiveDate, NaiveTime};
use serde_json::{json, Value};
use web_push_native::p256;

#[derive(rust_embed::RustEmbed)]
#[folder = "tests/web"]
struct Web;

static M4: sqlx::migrate::Migrator = sqlx::migrate!("tests/m4");
static KINDS: &[NoticeKind] = &[NoticeKind { key: "film", label: "Neue Filme" }, NoticeKind { key: "frist", label: "Fristen" }];

async fn count(kit: &Kit, sql: &'static str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(&kit.db).await.unwrap()
}

async fn who(user: CurrentUser) -> Json<Value> {
    Json(json!({ "id": user.id, "name": user.username }))
}

async fn setup(name: &'static str) -> (Kit, Router) {
    let kit = Kit::init(testing::config(name), &M4).await.unwrap();
    let ext = Ext::new(kit.clone()).scope("lesen", "Lesen", Router::new().route("/film", get(who))).scope("eintragen", "Eintragen", Router::new().route("/neu", post(who)));
    let calls = Arc::new(AtomicUsize::new(0));
    let api = account_routes(kit.clone(), "1").merge(ext.routes()).merge(delete_account_routes(kit.clone(), |_, user| async move {
        if user.username == "gesperrt" { Err(AppError::Conflict("Kalender nicht erreichbar.".into())) } else { Ok(()) }
    }));
    let api = api.route("/zaehlen", post(move |body: Json<Value>| {
        let n = calls.fetch_add(1, Ordering::SeqCst) + 1;
        async move { if body["ok"] == false { Err(AppError::bad("Nein.")) } else { Ok(Json(json!({ "n": n }))) } }
    }));
    let router = app_with_ext::<Web>(&kit, api, ext);
    for user in ["alice", "bob"] {
        call(&router, user, "GET", "/api/me", None).await;
    }
    (kit, router)
}

async fn new_key(app: &Router, user: &str, scopes: Value) -> String {
    let (status, body) = call(app, user, "POST", "/api/keys", Some(json!({ "name": "Uhr", "scopes": scopes }))).await;
    assert_eq!(status, 201);
    body["key"].as_str().unwrap().to_string()
}

#[tokio::test]
async fn schluessel_duerfen_nur_was_sie_sollen_und_sehen_nur_den_besitzer() {
    let (kit, app) = setup("schluessel").await;
    let key = new_key(&app, "alice", json!(["lesen"])).await;
    let (status, body) = call_ext(&app, Some(&key), "GET", "/ext/film", None).await;
    assert_eq!((status, &body["name"]), (200, &json!("alice")));
    assert_eq!(call_ext(&app, Some(&key), "POST", "/ext/neu", None).await.0, 403);
    assert_eq!(call_ext(&app, None, "GET", "/ext/film", None).await.0, 401);
    assert_eq!(call_ext(&app, Some(&key), "GET", "/ext/nichts", None).await.0, 404);
    // Unter /api zählt nur die Anmeldung, unter /ext nur der Schlüssel.
    assert_eq!(call_ext(&app, Some(&key), "GET", "/api/me", None).await.0, 403);
    assert_eq!(call(&app, "alice", "GET", "/ext/film", None).await.0, 401);

    // Im Klartext steht er nirgends.
    let (hash, list) = (sqlx::query_scalar::<_, String>("SELECT hash FROM kit_keys").fetch_one(&kit.db).await.unwrap(), call(&app, "alice", "GET", "/api/keys", None).await.1);
    assert!(!key.contains(&hash) && !list.to_string().contains(&key));
    assert_eq!(list["keys"][0]["scopes"], json!(["Lesen"]));
    assert!(list["keys"][0]["last_used_at"].is_i64());

    let path = format!("/api/keys/{}", list["keys"][0]["id"]);
    assert_eq!(call(&app, "bob", "GET", "/api/keys", None).await.1["keys"], json!([]));
    assert_eq!(call(&app, "bob", "DELETE", &path, None).await.0, 404);
    assert_eq!(call(&app, "alice", "DELETE", &path, None).await.0, 204);
    assert_eq!(call_ext(&app, Some(&key), "GET", "/ext/film", None).await.0, 401);

    for bad in [json!({ "name": "", "scopes": ["lesen"] }), json!({ "name": "a", "scopes": [] }), json!({ "name": "a", "scopes": ["alles"] })] {
        assert_eq!(call(&app, "alice", "POST", "/api/keys", Some(bad)).await.0, 400);
    }
    for _ in 0..20 {
        new_key(&app, "alice", json!(["lesen", "eintragen"])).await;
    }
    assert_eq!(call(&app, "alice", "POST", "/api/keys", Some(json!({ "name": "a", "scopes": ["lesen"] }))).await.0, 400);
}

#[tokio::test]
async fn raten_wird_gebremst_ohne_gueltige_schluessel_anderer_absender_zu_sperren() {
    let (_, app) = setup("raten").await;
    let key = new_key(&app, "alice", json!(["lesen"])).await;
    for _ in 0..20 {
        assert_eq!(call_ext(&app, Some("falsch"), "GET", "/ext/film", None).await.0, 401);
    }
    assert_eq!(call_ext(&app, Some("falsch"), "GET", "/ext/film", None).await.0, 429);
    let req = Request::builder().uri("/ext/film").header("authorization", format!("Bearer {key}")).body(Body::empty()).unwrap();
    assert_eq!(testing::send(&app, req, "203.0.113.10").await.0, 200);
}

#[tokio::test]
async fn derselbe_auftrag_wirkt_nur_einmal() {
    let (kit, app) = setup("einmal").await;
    let run = |user: &'static str, key: &'static str, ok: bool| {
        let app = app.clone();
        async move {
            let req = Request::builder().method("POST").uri("/api/zaehlen").header("remote-user", user).header("content-type", "application/json").header("x-kit-once", key);
            testing::send(&app, req.body(Body::from(json!({ "ok": ok }).to_string())).unwrap(), "127.0.0.1").await
        }
    };
    const A: &str = "auftrag-aaaaaaaaaaaa";
    assert_eq!(run("alice", A, true).await, (200, json!({ "n": 1 })));
    assert_eq!(run("alice", A, true).await, (200, json!({ "repeated": true })));
    assert_eq!(run("bob", A, true).await, (200, json!({ "n": 2 })), "gilt je Nutzer");
    // Gescheitertes darf noch einmal.
    const B: &str = "auftrag-bbbbbbbbbbbb";
    assert_eq!(run("alice", B, false).await.0, 400);
    assert_eq!(run("alice", B, true).await, (200, json!({ "n": 4 })));
    assert_eq!(run("alice", "kurz", true).await.0, 400);
    // Läuft noch: später wieder. Nach einem Absturz: neuer Versuch.
    sqlx::query("UPDATE kit_once SET done = 0").execute(&kit.db).await.unwrap();
    assert_eq!(run("alice", A, true).await.0, 429);
    sqlx::query("UPDATE kit_once SET at = at - 300").execute(&kit.db).await.unwrap();
    assert_eq!(run("alice", A, true).await, (200, json!({ "n": 5 })));
}

#[tokio::test]
async fn einrichtung_gilt_je_nutzer() {
    let (_, app) = setup("einrichtung").await;
    let state = |user: &'static str| {
        let app = app.clone();
        async move { let me = call(&app, user, "GET", "/api/me", None).await.1; (me["setup"].clone(), me["tour"].clone()) }
    };
    assert_eq!(state("alice").await, (json!("offen"), json!(false)));
    assert_eq!(call(&app, "alice", "PUT", "/api/me/progress", Some(json!({ "tour": true }))).await.0, 204);
    assert_eq!(call(&app, "alice", "PUT", "/api/me/progress", Some(json!({ "setup": "fertig" }))).await.0, 204);
    assert_eq!(call(&app, "alice", "PUT", "/api/me/progress", Some(json!({ "setup": "x" }))).await.0, 400);
    assert_eq!(state("alice").await, (json!("fertig"), json!(true)));
    assert_eq!(state("bob").await, (json!("offen"), json!(false)));
}

#[tokio::test]
async fn konto_loeschen_nimmt_alles_mit_oder_nichts() {
    let (kit, app) = setup("loeschen").await;
    let key = new_key(&app, "alice", json!(["lesen"])).await;
    sqlx::query("INSERT INTO films (user_id, title) VALUES (1, 'Von Alice'), (2, 'Von Bob')").execute(&kit.db).await.unwrap();
    let delete = |user: &'static str, name: &'static str| {
        let app = app.clone();
        async move { call(&app, user, "DELETE", "/api/me", Some(json!({ "username": name }))).await.0 }
    };
    assert_eq!(delete("alice", "bob").await, 400);
    assert_eq!(delete("gesperrt", "gesperrt").await, 409);
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM users").await, 3);

    // Eine Tabelle ohne Verweis: nichts löschen, statt es zu behaupten.
    sqlx::query("CREATE TABLE vergessen (user_id INTEGER)").execute(&kit.db).await.unwrap();
    sqlx::query("INSERT INTO vergessen VALUES (1)").execute(&kit.db).await.unwrap();
    assert_eq!(delete("alice", "alice").await, 500);
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM films").await, 2);
    sqlx::query("DROP TABLE vergessen").execute(&kit.db).await.unwrap();

    assert_eq!(delete("alice", "alice").await, 204);
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM films").await, 1);
    assert_eq!(call_ext(&app, Some(&key), "GET", "/ext/film", None).await.0, 401);
    // Danach beginnt ein neues, leeres Konto.
    assert_eq!(call(&app, "alice", "GET", "/api/me", None).await.0, 200);
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM users WHERE username = 'alice'").await, 1);
}

/// Nimmt an, was sonst ntfy und die Push-Dienste bekommen.
#[derive(Clone, Default)]
struct Post {
    seen: Arc<Mutex<Vec<(HeaderMap, Bytes)>>>,
}

impl Post {
    async fn start() -> (Self, String) {
        let post_box = Self::default();
        let take = |State(s): State<Post>, headers: HeaderMap, body: Bytes| async move { s.seen.lock().unwrap().push((headers, body)); StatusCode::CREATED };
        let server = Router::new().route("/", post(take)).route("/geraet", post(take)).route("/weg", post(|| async { StatusCode::GONE })).route("/kaputt", post(|| async { StatusCode::BAD_REQUEST }));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let server = server.with_state(post_box.clone());
        tokio::spawn(async move { axum::serve(listener, server).await.unwrap() });
        (post_box, base)
    }

    fn take(&self) -> Vec<(HeaderMap, Bytes)> {
        std::mem::take(&mut self.seen.lock().unwrap())
    }
}

async fn notify_setup(name: &'static str) -> (Kit, Router, Notify, Post, String) {
    let mut config = testing::config(name);
    config.public_url = Some("https://film.example.org".into());
    let kit = Kit::init(config, &M4).await.unwrap();
    let notify = Notify::with_fetcher(&kit, KINDS, Fetcher::for_tests(&kit).unwrap()).unwrap().action("gesehen", |kit, user, title| async move {
        if title == "kaputt" { return Err(AppError::Conflict("Geht gerade nicht.".into())); }
        sqlx::query("INSERT INTO films (user_id, title) VALUES (?, ?)").bind(user.id).bind(title).execute(&kit.db).await?;
        Ok(())
    });
    let ext = Ext::new(kit.clone()).open(notify.links());
    let router = app_with_ext::<Web>(&kit, account_routes(kit.clone(), "1").merge(notify.routes()), ext);
    for user in ["alice", "bob"] {
        call(&router, user, "GET", "/api/me", None).await;
    }
    let (mailbox, base) = Post::start().await;
    (kit, router, notify, mailbox, base)
}

fn time(hour: u32) -> NaiveTime {
    NaiveTime::from_hms_opt(hour, 0, 0).unwrap()
}

const SENT: Delivery = Delivery { sent: 1, failed: 0, held: false };
const NOTHING: Delivery = Delivery { sent: 0, failed: 0, held: false };

#[tokio::test]
async fn ntfy_mit_zugang_knopf_und_themen() {
    let (kit, app, notify, mailbox, base) = notify_setup("ntfy").await;
    let save = |body: Value| { let app = app.clone(); async move { call(&app, "alice", "PUT", "/api/notify/ntfy", Some(body)).await.0 } };
    assert_eq!(notify.send_at(1, Notice::new("film", "Neu", ""), time(12)).await.unwrap(), NOTHING, "ohne Weg passiert nichts");
    assert_eq!(save(json!({ "server": base, "topic": "nicht erlaubt!" })).await, 400);
    assert_eq!(save(json!({ "server": base, "topic": "alice-1", "token": "tk_geheim" })).await, 204);

    // Der Zugang verlässt den Server nur in Richtung ntfy und steht verschlüsselt in der Datenbank.
    let (_, shown) = call(&app, "alice", "GET", "/api/notify", None).await;
    assert_eq!((&shown["ntfy"]["has_token"], shown.to_string().contains("geheim")), (&json!(true), false));
    let stored: String = sqlx::query_scalar("SELECT ntfy_token FROM kit_notify").fetch_one(&kit.db).await.unwrap();
    assert!(!stored.contains("geheim"));

    let notice = Notice::new("film", "Neuer Film", "Heute im Kino").url("/#/film/7").button("Gesehen", "gesehen", "Dune").once("film/7");
    assert_eq!(notify.send_at(1, notice.clone(), time(12)).await.unwrap(), SENT);
    assert_eq!(notify.send_at(1, notice, time(12)).await.unwrap(), NOTHING, "once");
    let (headers, body) = mailbox.take().remove(0);
    assert_eq!(headers["authorization"], "Bearer tk_geheim");
    let msg: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!((&msg["topic"], &msg["click"]), (&json!("alice-1"), &json!("https://film.example.org/#/film/7")));

    // Der Knopf wirkt genau einmal und nur für alice.
    let path = msg["actions"][0]["url"].as_str().unwrap().strip_prefix("https://film.example.org").unwrap().to_string();
    assert_eq!(call_ext(&app, None, "POST", "/ext/do/erfunden", None).await.0, 403);
    assert_eq!(call_ext(&app, None, "POST", &path, None).await.0, 204);
    assert_eq!(call_ext(&app, None, "POST", &path, None).await.0, 403);
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM films WHERE user_id = 1 AND title = 'Dune'").await, 1);

    // Scheitert die Aktion, geht der Knopf noch einmal. Abgelaufen geht er nie.
    notify.send_at(1, Notice::new("film", "x", "").button("Gesehen", "gesehen", "kaputt"), time(12)).await.unwrap();
    let msg: Value = serde_json::from_slice(&mailbox.take().remove(0).1).unwrap();
    let path = msg["actions"][0]["url"].as_str().unwrap().strip_prefix("https://film.example.org").unwrap().to_string();
    assert_eq!(call_ext(&app, None, "POST", &path, None).await.0, 409);
    assert_eq!(call_ext(&app, None, "POST", &path, None).await.0, 409);
    sqlx::query("UPDATE kit_links SET expires_at = unixepoch() - 1").execute(&kit.db).await.unwrap();
    assert_eq!(call_ext(&app, None, "POST", &path, None).await.0, 403);

    // Abgeschaltetes Thema. Unbekanntes Thema ist ein Fehler im Programm.
    assert_eq!(call(&app, "alice", "PUT", "/api/notify", Some(json!({ "muted": ["film"] }))).await.0, 204);
    assert_eq!(notify.send_at(1, Notice::new("film", "a", ""), time(12)).await.unwrap(), NOTHING);
    assert_eq!(notify.send_at(1, Notice::new("frist", "a", ""), time(12)).await.unwrap(), SENT);
    assert!(notify.send_at(1, Notice::new("gibtsnicht", "a", ""), time(12)).await.is_err());

    // Ein anderer Server bekommt den alten Zugang nicht.
    mailbox.take();
    assert_eq!(save(json!({ "server": base, "topic": "alice-2" })).await, 204);
    assert!(call(&app, "alice", "GET", "/api/notify", None).await.1["ntfy"]["has_token"] == true);
    assert_eq!(save(json!({ "server": format!("{base}/kaputt"), "topic": "alice-2" })).await, 204);
    assert!(call(&app, "alice", "GET", "/api/notify", None).await.1["ntfy"]["has_token"] == false);
    // Nichts kam an: `once` wird wieder frei.
    let again = Notice::new("frist", "a", "").once("frist/1");
    let failed = Delivery { sent: 0, failed: 1, held: false };
    assert_eq!(notify.send_at(1, again.clone(), time(12)).await.unwrap(), failed);
    assert_eq!(notify.send_at(1, again, time(12)).await.unwrap(), failed);
}

#[tokio::test]
async fn ruhezeit_haelt_zurueck_und_reicht_nach() {
    let (kit, app, notify, mailbox, base) = notify_setup("ruhe").await;
    call(&app, "alice", "PUT", "/api/notify/ntfy", Some(json!({ "server": base, "topic": "a" }))).await;
    for bad in [json!({ "muted": [], "quiet_from": "22:00" }), json!({ "muted": [], "quiet_from": "25:00", "quiet_to": "07:00" }), json!({ "muted": [], "quiet_from": "07:00", "quiet_to": "07:00" })] {
        assert_eq!(call(&app, "alice", "PUT", "/api/notify", Some(bad)).await.0, 400);
    }
    call(&app, "alice", "PUT", "/api/notify", Some(json!({ "muted": [], "quiet_from": "22:00", "quiet_to": "07:00" }))).await;

    assert!(notify.send_at(1, Notice::new("film", "Erste", "").tag("t"), time(23)).await.unwrap().held);
    assert!(notify.send_at(1, Notice::new("film", "Zweite", "").tag("t"), time(23)).await.unwrap().held);
    assert!(notify.send_at(1, Notice::new("film", "Ohne", ""), time(23)).await.unwrap().held);
    assert_eq!(notify.send_at(1, Notice::new("film", "Vorbei", "").skip_when_quiet(), time(23)).await.unwrap(), NOTHING);
    assert_eq!(call(&app, "alice", "POST", "/api/notify/test", None).await.1["sent"], 1, "Testen geht immer");
    mailbox.take();

    let day = NaiveDate::from_ymd_opt(2026, 12, 28).unwrap();
    notify.tick(day.and_time(time(6))).await;
    assert_eq!(mailbox.take().len(), 0);
    notify.tick(day.and_time(time(7))).await;
    let titles: Vec<String> = mailbox.take().iter().map(|(_, b)| serde_json::from_slice::<Value>(b).unwrap()["title"].as_str().unwrap().to_string()).collect();
    assert_eq!(titles, ["Zweite", "Ohne"]);
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM kit_held").await, 0);
}

#[tokio::test]
async fn push_ist_verschluesselt_und_vergisst_alte_geraete() {
    use p256::elliptic_curve::{sec1::ToSec1Point as _, Generate as _};
    let (kit, app, notify, mailbox, base) = notify_setup("push").await;
    let secret = p256::SecretKey::generate();
    let auth = [7u8; 16];
    let device = |path: &str| json!({
        "name": "Handy", "endpoint": format!("{base}{path}"),
        "keys": { "p256dh": Base64UrlUnpadded::encode_string(secret.public_key().to_sec1_point(false).as_bytes()), "auth": Base64UrlUnpadded::encode_string(&auth) },
    });
    assert_eq!(call(&app, "alice", "POST", "/api/notify/devices", Some(json!({ "name": "x", "endpoint": base, "keys": { "p256dh": "AA", "auth": "AA" } }))).await.0, 400);
    for path in ["/geraet", "/weg"] {
        assert_eq!(call(&app, "alice", "POST", "/api/notify/devices", Some(device(path))).await.0, 204);
    }
    assert_eq!(notify.send_at(1, Notice::new("film", "Geheimer Titel", "").button("Gesehen", "gesehen", "Dune"), time(12)).await.unwrap(), SENT);
    let (headers, body) = mailbox.take().remove(0);
    assert_eq!(headers["content-encoding"], "aes128gcm");
    assert!(headers["authorization"].to_str().unwrap().starts_with("vapid "));
    assert!(!body.windows(8).any(|w| w == b"Geheimer"));
    let msg: Value = serde_json::from_slice(&web_push_native::decrypt(body.to_vec(), &secret, &auth).unwrap()).unwrap();
    assert_eq!(msg["title"], "Geheimer Titel");
    assert_eq!(call_ext(&app, None, "POST", msg["buttons"][0]["path"].as_str().unwrap(), None).await.0, 204);
    assert_eq!(count(&kit, "SELECT COUNT(*) FROM kit_devices").await, 1, "410 heißt: abgemeldet");

    // Der Schlüssel bleibt nach einem Neustart, sonst wären alle Geräte abgemeldet.
    let shown = call(&app, "alice", "GET", "/api/notify", None).await.1;
    let restarted = Notify::with_fetcher(&kit, KINDS, Fetcher::for_tests(&kit).unwrap()).unwrap();
    let after = bauhaus_kit::app::<Web>(&kit, restarted.routes());
    assert_eq!(call(&after, "alice", "GET", "/api/notify", None).await.1["push_key"], shown["push_key"]);

    let path = format!("/api/notify/devices/{}", shown["devices"][0]["id"].as_str().unwrap());
    assert_eq!(call(&app, "bob", "DELETE", &path, None).await.0, 404);
    // Meldet sich bob auf demselben Gerät an, bekommt alice dort nichts mehr.
    call(&app, "bob", "POST", "/api/notify/devices", Some(device("/geraet"))).await;
    assert_eq!(notify.send_at(1, Notice::new("film", "Für Alice", ""), time(12)).await.unwrap(), NOTHING);
    // Im echten Betrieb nur bekannte Push-Dienste.
    let real = bauhaus_kit::app::<Web>(&kit, Notify::new(&kit, KINDS).unwrap().routes());
    assert_eq!(call(&real, "alice", "POST", "/api/notify/devices", Some(device("/geraet"))).await.0, 400);
    assert_eq!(call(&real, "alice", "PUT", "/api/notify/ntfy", Some(json!({ "server": "https://192.168.1.2", "topic": "a" }))).await.0, 400);
}

/// Ein Nutzer teilt ein Regal: Nur sein Link zeigt es, es bleibt aktuell, und zurückgezogen ist es sofort weg.
#[tokio::test]
async fn impressum_ohne_anmeldung_und_hinweis_nur_fuer_den_admin() {
    use bauhaus_kit::{legal_page::Operator, Legal};
    let kit = Kit::init(testing::config("recht"), &M4).await.unwrap();
    let facts = r#"{ "public": true, "data": [], "rights": { "export": "Werkzeuge", "delete": "Konto" } }"#;
    let legal = Legal::with(&kit, facts, Operator { name: Some("Erika".into()), ..Default::default() }).unwrap();
    let app = app_with_ext::<Web>(&kit, legal.routes(), Ext::new(kit.clone()).open(legal.links()));
    for path in ["/ext/impressum", "/ext/datenschutz"] {
        assert_eq!(call_ext(&app, None, "GET", path, None).await.0, 200, "{path}");
    }
    assert_eq!(call_ext(&app, None, "GET", "/api/legal", None).await.0, 403);
    assert_eq!(call(&app, "anna", "GET", "/api/legal", None).await.0, 403);
    assert_eq!(call(&app, "admin", "GET", "/api/legal", None).await.1, json!({ "missing": ["LEGAL_ADDRESS", "LEGAL_EMAIL", "LEGAL_LOG_DAYS"] }));
    // Ohne Seiten für Fremde fehlt nichts.
    let private = Legal::with(&kit, &facts.replace("true", "false"), Operator::default()).unwrap();
    assert_eq!(call(&bauhaus_kit::app::<Web>(&kit, private.routes()), "admin", "GET", "/api/legal", None).await.1, json!({ "missing": [] }));
}

#[tokio::test]
async fn geteiltes_regal_ist_oeffentlich_bis_zum_widerruf() {
    use bauhaus_kit::{Look, Shares, Shelf, ShelfItem};
    let kit = Kit::init(testing::config("regal"), &M4).await.unwrap();
    let titles = Arc::new(Mutex::new(vec!["Metropolis"]));
    let now = titles.clone();
    let shares = Shares::new(kit.clone(), move |_, user, what| {
        let items = now.lock().unwrap().iter().map(|t| ShelfItem { id: "1".into(), title: (*t).into(), size: Some(153), imprint: Some("Serie"), ..Default::default() }).collect();
        async move {
            if what != "jahr/2026" {
                return Err(AppError::NotFound);
            }
            Ok(Shelf { owner: Some(format!("<b>{user}</b>")), title: "Gesehen {{text}}".into(), mark: Some("2026".into()), unit: "Minuten", look: Look::Dvd, nouns: ["Film", "Filme"], order: None, review: None, items })
        }
    });
    let app = app_with_ext::<Web>(&kit, shares.routes(), Ext::new(kit.clone()).open(shares.links()));
    let what = Some(json!({ "what": "jahr/2026" }));

    assert_eq!(call_ext(&app, None, "POST", "/api/shares", what.clone()).await.0, 403);
    assert_eq!(call_ext(&app, None, "GET", "/api/shares/vorschau?what=jahr/2026", None).await.0, 403);
    assert_eq!(call(&app, "anna", "GET", "/api/shares/vorschau?what=jahr/2026", None).await.1["mark"], "2026");
    assert_eq!(call(&app, "anna", "POST", "/api/shares", Some(json!({ "what": "jahr/1999" }))).await.0, 404);
    let (status, anna) = call(&app, "anna", "POST", "/api/shares", what.clone()).await;
    assert_eq!(status, 200);
    assert_eq!(call(&app, "anna", "POST", "/api/shares", what.clone()).await.1, anna);
    let ben = call(&app, "ben", "POST", "/api/shares", what).await.1;
    assert_ne!(ben["path"], anna["path"]);
    assert_eq!(call(&app, "anna", "GET", "/api/shares", None).await.1, json!([anna]));

    let path = anna["path"].as_str().unwrap().to_string();
    let data = format!("{path}/daten");
    assert_eq!(call_ext(&app, None, "GET", &data, None).await.1["items"][0]["title"], "Metropolis");
    assert_eq!(call_ext(&app, None, "GET", &data, None).await.1["look"], "dvd");
    assert_eq!(call_ext(&app, None, "GET", &data, None).await.1["items"][0]["imprint"], "Serie");
    titles.lock().unwrap().push("M");
    assert_eq!(call_ext(&app, None, "GET", &data, None).await.1["items"].as_array().unwrap().len(), 2);

    let mut req = Request::get(&path).body(Body::empty()).unwrap();
    req.extensions_mut().insert(axum::extract::ConnectInfo("203.0.113.9:4000".parse::<std::net::SocketAddr>().unwrap()));
    let resp = tower::ServiceExt::oneshot(app.clone(), req).await.unwrap();
    assert_eq!(resp.headers()["referrer-policy"], "no-referrer");
    let html = String::from_utf8(axum::body::to_bytes(resp.into_body(), usize::MAX).await.unwrap().to_vec()).unwrap();
    assert!(html.contains("&lt;/b&gt;: Gesehen {{text}} 2026</title>") && html.contains("content=\"2 Filme\"") && !html.contains("<b>"));

    // Empfehlungen: Neue Links nehmen sie an, nur der Besitzer sieht sie und schaltet sie ab.
    let tip = |title: &str, website: &str| Some(json!({ "title": title, "name": " Uli\n B. ", "message": "<b>Gut</b>", "website": website }));
    let send = format!("{path}/vorschlag");
    assert_eq!(call_ext(&app, None, "GET", &data, None).await.1["tips"], true);
    assert_eq!(call_ext(&app, None, "POST", "/ext/regal/falsch/vorschlag", tip("Alien", "")).await.0, 404);
    assert_eq!(call_ext(&app, None, "POST", &send, tip("Alien", "")).await.0, 204);
    assert_eq!(call_ext(&app, None, "POST", &send, tip("Werbung", "http://x")).await.0, 204);
    assert_eq!(call_ext(&app, None, "POST", &send, tip(" ", "")).await.0, 400);
    let (_, tips) = call(&app, "anna", "GET", "/api/shares/tipps", None).await;
    assert_eq!((tips.as_array().unwrap().len(), &tips[0]["title"], &tips[0]["name"]), (1, &json!("Alien"), &json!("Uli B.")));
    assert_eq!(call(&app, "ben", "GET", "/api/shares/tipps", None).await.1, json!([]));
    let one = format!("/api/shares/tipps/{}", tips[0]["id"]);
    assert_eq!(call(&app, "ben", "DELETE", &one, None).await.0, 404);
    assert_eq!(call(&app, "anna", "DELETE", &one, None).await.0, 204);
    let own = format!("/api/shares/{}", anna["id"]);
    assert_eq!(call(&app, "ben", "PUT", &own, Some(json!({ "tips": false }))).await.0, 404);
    assert_eq!(call(&app, "anna", "PUT", &own, Some(json!({ "tips": false }))).await.0, 204);
    assert_eq!(call_ext(&app, None, "POST", &send, tip("Alien", "")).await.0, 404);
    assert_eq!(call_ext(&app, None, "GET", &data, None).await.1["tips"], false);
    assert_eq!(call(&app, "anna", "PUT", &own, Some(json!({ "tips": true }))).await.0, 204);
    for left in [204, 204, 429] {
        assert_eq!(call_ext(&app, None, "POST", &send, tip("Alien", "")).await.0, left);
    }

    // Ein zweites Regal: nur als saubere Adresse, nur vom Besitzer. Empfehlungen bleiben davon unberührt.
    let pair = |url: &str| Some(json!({ "partner": url, "mode": "vergleich" }));
    assert_eq!(call(&app, "anna", "PUT", &own, pair("https://a.de; script-src */x")).await.0, 400);
    assert_eq!(call(&app, "ben", "PUT", &own, pair("https://a.de/s/r/x")).await.0, 404);
    assert_eq!(call(&app, "anna", "PUT", &own, pair("https://a.de/s/r/x?ordnung=farbe")).await.0, 204);
    let shown = call_ext(&app, None, "GET", &data, None).await.1;
    assert_eq!((&shown["partner"], &shown["tips"]), (&json!({ "url": "https://a.de/s/r/x", "mode": "vergleich" }), &json!(true)));
    assert_eq!(call(&app, "anna", "PUT", &own, Some(json!({ "partner": "" }))).await.0, 204);
    assert_eq!(call_ext(&app, None, "GET", &data, None).await.1["partner"], Value::Null);
    assert_eq!(call_ext(&app, None, "GET", &format!("{path}/einbetten"), None).await.0, 200);

    // In der Datenbank steht der Link nicht lesbar.
    let token = path.rsplit('/').next().unwrap();
    let plain: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM kit_shares WHERE hash = ?1 OR sealed LIKE '%' || ?1 || '%'").bind(token).fetch_one(&kit.db).await.unwrap();
    assert_eq!(plain, 0);

    let id = &anna["id"];
    assert_eq!(call(&app, "ben", "DELETE", &format!("/api/shares/{id}"), None).await.0, 404);
    assert_eq!(call(&app, "anna", "DELETE", &format!("/api/shares/{id}"), None).await.0, 204);
    assert_eq!(call_ext(&app, None, "GET", &data, None).await.0, 404);
    assert_eq!(call_ext(&app, None, "GET", &path, None).await.0, 404);
    assert_eq!(call_ext(&app, None, "GET", ben["path"].as_str().unwrap(), None).await.0, 200);
}
