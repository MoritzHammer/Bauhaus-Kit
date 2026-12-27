//! Beispiel für einen Bereich der App: Einträge mit Bewertung, je Nutzer getrennt.

use std::collections::HashSet;

use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::Response,
    routing::{get, post, put},
    Json, Router,
};
use bauhaus_kit::{csv_download, json_download, AppError, AppResult, CurrentUser, Ext, ImportFile, Importer, Kit};
use serde::{Deserialize, Serialize};
use sqlx::SqliteConnection;

pub fn routes(kit: Kit) -> Router {
    Router::new()
        .route("/entries", get(list).post(create))
        .route("/entries/{id}", put(update).delete(remove))
        .route("/entries/{id}/restore", post(restore))
        .route("/export.csv", get(export_csv))
        .route("/export.json", get(export_json))
        .with_state(kit)
}

/// Was ein Zugangsschlüssel darf: `/ext/entries` lesen, eintragen oder beides. Ändern und Löschen gehen nur angemeldet.
pub fn keys(ext: Ext, kit: Kit) -> Ext {
    ext.scope("lesen", "Einträge lesen", Router::new().route("/entries", get(list)).with_state(kit.clone()))
        .scope("eintragen", "Einträge anlegen", Router::new().route("/entries", post(create)).with_state(kit))
}

#[derive(Serialize, sqlx::FromRow)]
struct Entry {
    id: i64,
    title: String,
    rating: Option<i64>,
    created_at: String,
}

#[derive(Deserialize)]
pub struct EntryInput {
    title: String,
    rating: Option<i64>,
}

impl EntryInput {
    fn check(self) -> AppResult<Self> {
        let title = self.title.trim().to_string();
        if title.is_empty() || title.chars().count() > 200 {
            return Err(AppError::bad("Der Titel braucht 1 bis 200 Zeichen."));
        }
        if self.rating.is_some_and(|r| !(1..=10).contains(&r)) {
            return Err(AppError::bad("Die Bewertung liegt zwischen einem halben und fünf Sternen."));
        }
        Ok(Self { title, rating: self.rating })
    }
}

async fn list(State(kit): State<Kit>, user: CurrentUser) -> AppResult<Json<Vec<Entry>>> {
    Ok(Json(all(&kit, &user).await?))
}

async fn all(kit: &Kit, user: &CurrentUser) -> AppResult<Vec<Entry>> {
    Ok(sqlx::query_as(
        "SELECT id, title, rating, created_at FROM entries
         WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC",
    )
    .bind(user.id)
    .fetch_all(&kit.db)
    .await?)
}

async fn export_csv(State(kit): State<Kit>, user: CurrentUser) -> AppResult<Response> {
    let stars = |r: i64| (r as f64 / 2.0).to_string().replace('.', ",");
    let rows = all(&kit, &user).await?.into_iter().map(|e| vec![e.title, e.rating.map(stars).unwrap_or_default(), e.created_at]);
    csv_download("eintraege", &["Titel", "Sterne", "Angelegt"], rows)
}

async fn export_json(State(kit): State<Kit>, user: CurrentUser) -> AppResult<Response> {
    json_download("eintraege", &all(&kit, &user).await?)
}

/// CSV mit den Spalten Titel und Sterne (0,5 bis 5), wie sie der eigene Export schreibt.
#[derive(Clone)]
pub struct Import;

impl Importer for Import {
    type Item = EntryInput;

    fn parse(&self, file: &ImportFile) -> AppResult<Vec<Result<EntryInput, String>>> {
        let table = file.csv()?;
        let (title, stars) = (table.require(&["Titel", "Title"])?, table.column(&["Sterne", "Rating"]));
        let read = |row: &bauhaus_kit::transfer::Row| {
            let rating = match row.get(stars).map(|v| v.replace(',', ".").parse::<f64>()) {
                None => None,
                // Der Bereich wird unten geprüft, hier zählt nur: halbe Sterne, keine Drittel.
                Some(Ok(v)) if (v * 2.0).fract() == 0.0 => Some((v * 2.0) as i64),
                Some(_) => return Err("Die Sterne sind keine Zahl in halben Schritten.".to_string()),
            };
            EntryInput { title: row.get(Some(title)).unwrap_or_default().into(), rating }.check().map_err(|e| e.to_string())
        };
        Ok(table.rows.iter().map(read).collect())
    }

    fn describe(&self, item: &EntryInput) -> (String, String) {
        (item.title.clone(), item.rating.map(|r| format!("{} Sterne", (r as f64 / 2.0).to_string().replace('.', ","))).unwrap_or_default())
    }

    fn key(&self, item: &EntryInput) -> String {
        item.title.to_lowercase()
    }

    async fn existing(&self, db: &mut SqliteConnection, user: &CurrentUser) -> AppResult<HashSet<String>> {
        let titles: Vec<String> = sqlx::query_scalar("SELECT title FROM entries WHERE user_id = ? AND deleted_at IS NULL").bind(user.id).fetch_all(db).await?;
        Ok(titles.iter().map(|t| t.to_lowercase()).collect())
    }

    async fn insert(&self, db: &mut SqliteConnection, user: &CurrentUser, item: &EntryInput) -> AppResult<()> {
        sqlx::query("INSERT INTO entries (user_id, title, rating) VALUES (?, ?, ?)")
            .bind(user.id)
            .bind(&item.title)
            .bind(item.rating)
            .execute(db)
            .await?;
        Ok(())
    }
}

async fn create(State(kit): State<Kit>, user: CurrentUser, Json(input): Json<EntryInput>) -> AppResult<(StatusCode, Json<Entry>)> {
    let input = input.check()?;
    let entry = sqlx::query_as("INSERT INTO entries (user_id, title, rating) VALUES (?, ?, ?) RETURNING id, title, rating, created_at")
        .bind(user.id)
        .bind(input.title)
        .bind(input.rating)
        .fetch_one(&kit.db)
        .await?;
    Ok((StatusCode::CREATED, Json(entry)))
}

async fn update(State(kit): State<Kit>, user: CurrentUser, Path(id): Path<i64>, Json(input): Json<EntryInput>) -> AppResult<Json<Entry>> {
    let input = input.check()?;
    sqlx::query_as(
        "UPDATE entries SET title = ?, rating = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL
         RETURNING id, title, rating, created_at",
    )
    .bind(input.title)
    .bind(input.rating)
    .bind(id)
    .bind(user.id)
    .fetch_optional(&kit.db)
    .await?
    .map(Json)
    .ok_or(AppError::NotFound)
}

/// Löschen setzt nur eine Marke, damit „Rückgängig“ alles zurückbringt.
async fn remove(State(kit): State<Kit>, user: CurrentUser, Path(id): Path<i64>) -> AppResult<StatusCode> {
    set_deleted(&kit, &user, id, true).await
}

async fn restore(State(kit): State<Kit>, user: CurrentUser, Path(id): Path<i64>) -> AppResult<StatusCode> {
    set_deleted(&kit, &user, id, false).await
}

async fn set_deleted(kit: &Kit, user: &CurrentUser, id: i64, deleted: bool) -> AppResult<StatusCode> {
    let done = sqlx::query(
        "UPDATE entries SET deleted_at = CASE WHEN ?1 THEN strftime('%Y-%m-%dT%H:%M:%SZ', 'now') END
         WHERE id = ?2 AND user_id = ?3 AND (deleted_at IS NULL) = ?1",
    )
    .bind(deleted)
    .bind(id)
    .bind(user.id)
    .execute(&kit.db)
    .await?;
    if done.rows_affected() == 0 { Err(AppError::NotFound) } else { Ok(StatusCode::NO_CONTENT) }
}

#[cfg(test)]
mod tests {
    use bauhaus_kit::testing::{call, call_ext, config};
    use serde_json::{json, Value};

    /// Pflichttest für jeden Bereich: Ein zweiter Nutzer darf nichts sehen und nichts ändern.
    #[tokio::test]
    async fn zweiter_nutzer_kommt_nicht_an_fremde_daten() {
        let (_, app, _) = crate::build(config("isolation")).await.unwrap();
        let (status, entry) = call(&app, "alice", "POST", "/api/entries", Some(json!({ "title": "Geheim", "rating": 9 }))).await;
        assert_eq!(status, 201);
        let path = format!("/api/entries/{}", entry["id"]);

        assert_eq!(call(&app, "bob", "GET", "/api/entries", None).await, (200, json!([])));
        assert_eq!(call(&app, "bob", "PUT", &path, Some(json!({ "title": "x" }))).await.0, 404);
        assert_eq!(call(&app, "bob", "DELETE", &path, None).await.0, 404);
        assert_eq!(call(&app, "alice", "DELETE", &path, None).await.0, 204);
        assert_eq!(call(&app, "bob", "GET", "/api/trash", None).await.1, json!([]));
        assert_eq!(call(&app, "bob", "GET", "/api/export.json", None).await.1, json!([]));
        assert_eq!(call(&app, "bob", "POST", &format!("{path}/restore"), None).await.0, 404);
        assert_eq!(call(&app, "alice", "POST", &format!("{path}/restore"), None).await.0, 204);

        let (_, list) = call(&app, "alice", "GET", "/api/entries", None).await;
        assert_eq!(list[0]["title"], "Geheim");
    }

    #[tokio::test]
    async fn schluessel_sehen_nur_den_besitzer_und_koennen_nur_was_erlaubt_ist() {
        let (_, app, _) = crate::build(config("schluessel")).await.unwrap();
        call(&app, "alice", "POST", "/api/entries", Some(json!({ "title": "Geheim" }))).await;
        let (_, made) = call(&app, "bob", "POST", "/api/keys", Some(json!({ "name": "Uhr", "scopes": ["eintragen"] }))).await;
        let key = made["key"].as_str();
        assert_eq!(call_ext(&app, key, "POST", "/ext/entries", Some(json!({ "title": "Vom Handgelenk" }))).await.0, 201);
        assert_eq!(call_ext(&app, key, "GET", "/ext/entries", None).await.0, 403);
        assert_eq!(call(&app, "alice", "GET", "/api/entries", None).await.1.as_array().unwrap().len(), 1);
        assert_eq!(call(&app, "bob", "GET", "/api/entries", None).await.1[0]["title"], "Vom Handgelenk");
    }

    #[tokio::test]
    async fn konto_loeschen_entfernt_nur_eigenes() {
        let (_, app, _) = crate::build(config("konto")).await.unwrap();
        for user in ["alice", "bob"] {
            call(&app, user, "POST", "/api/entries", Some(json!({ "title": user }))).await;
        }
        assert_eq!(call(&app, "alice", "DELETE", "/api/me", Some(json!({ "username": "alice" }))).await.0, 204);
        assert_eq!(call(&app, "alice", "GET", "/api/entries", None).await.1, json!([]));
        assert_eq!(call(&app, "bob", "GET", "/api/entries", None).await.1[0]["title"], "bob");
    }

    #[tokio::test]
    async fn eingaben_werden_geprueft() {
        let (_, app, _) = crate::build(config("eingaben")).await.unwrap();
        for bad in [json!({ "title": "  " }), json!({ "title": "a", "rating": 0 }), json!({ "title": "a", "rating": 11 })] {
            let (status, body): (u16, Value) = call(&app, "alice", "POST", "/api/entries", Some(bad)).await;
            assert_eq!(status, 400);
            assert!(body["message"].is_string());
        }
    }
}
