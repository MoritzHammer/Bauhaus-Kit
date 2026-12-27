//! Gemeinsame Server-Grundlage. Apps ändern diese Dateien nicht, sondern das Kit.

pub mod account;
pub mod assets;
pub mod auth;
pub mod backup;
pub mod config;
pub mod db;
pub mod error;
#[cfg(feature = "fetch")]
pub mod fetch;
#[cfg(feature = "images")]
pub mod images;
pub mod nightly;
pub mod server;
#[cfg(any(test, feature = "testing"))]
pub mod testing;
pub mod transfer;
pub mod trash;

pub use account::account_routes;
pub use auth::CurrentUser;
pub use config::{AuthMode, KitConfig};
pub use db::begin_write;
pub use error::{AppError, AppResult};
#[cfg(feature = "fetch")]
pub use fetch::Fetcher;
#[cfg(feature = "images")]
pub use images::Images;
pub use nightly::Nightly;
pub use server::{app, serve, Kit};
pub use transfer::{csv_download, import_routes, json_download, ImportFile, Importer};
pub use trash::{trash_routes, TrashKind};
