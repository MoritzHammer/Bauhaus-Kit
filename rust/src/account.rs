//! Konto und Verwaltung für die Einstellungsseite: `GET /api/me`, dazu die Sicherungen aus `backup.rs`.

use axum::{extract::State, routing::get, Json, Router};
use serde_json::{json, Value};

use crate::{backup, AppError, AppResult, AuthMode, CurrentUser, Kit};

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
        .with_state(kit.clone())
        .merge(backup::routes(kit))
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
