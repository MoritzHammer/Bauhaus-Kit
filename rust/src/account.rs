//! Konto und Verwaltung für die Einstellungsseite: `GET /api/me` und `GET /api/admin/backups`.

use axum::{extract::State, routing::get, Json, Router};
use serde_json::{json, Value};

use crate::{AppError, AppResult, AuthMode, CurrentUser, Kit};

impl Kit {
    /// Erste Zeile jedes Handlers der Verwaltung. Die Oberfläche blendet die Seite nur aus.
    pub fn require_admin(&self, user: &CurrentUser) -> AppResult<()> {
        if self.config.is_admin(&user.username) {
            return Ok(());
        }
        Err(AppError::Forbidden("Das darf nur der Admin.".into()))
    }
}

/// Mit `.merge(account_routes(kit.clone(), env!("CARGO_PKG_VERSION")))` zu den Routen der App nehmen.
/// Bringt eine App ein eigenes `/me` mit, lässt sie das hier weg und liefert dieselben Felder.
pub fn account_routes(kit: Kit, version: &'static str) -> Router {
    Router::new()
        .route("/me", get(move |State(kit): State<Kit>, user: CurrentUser| async move { me(&kit, &user, version) }))
        .route("/admin/backups", get(backups))
        .with_state(kit)
}

fn me(kit: &Kit, user: &CurrentUser, version: &str) -> Json<Value> {
    Json(json!({
        "username": user.username,
        "display_name": user.display_name,
        "auth_mode": if kit.config.auth_mode == AuthMode::None { "none" } else { "authelia" },
        "is_admin": kit.config.is_admin(&user.username),
        "version": version,
        "logout_url": kit.config.logout_url,
    }))
}

/// Neueste zuerst. Der Zeitstempel steht im Namen.
async fn backups(State(kit): State<Kit>, user: CurrentUser) -> AppResult<Json<Vec<Value>>> {
    kit.require_admin(&user)?;
    let mut files = Vec::new();
    for entry in std::fs::read_dir(kit.config.backups_dir())? {
        let entry = entry?;
        let meta = entry.metadata()?;
        if meta.is_file() {
            files.push((entry.file_name().to_string_lossy().into_owned(), meta.len()));
        }
    }
    files.sort_by(|a, b| b.cmp(a));
    Ok(Json(files.into_iter().map(|(name, bytes)| json!({ "name": name, "bytes": bytes })).collect()))
}
