mod entries;

use bauhaus_kit::{account_routes, app, import_routes, serve, server::init_logging, trash_routes, Kit, KitConfig, Nightly, TrashKind};
use sqlx::migrate::Migrator;

#[derive(rust_embed::RustEmbed)]
#[folder = "web/"]
struct Web;

static MIGRATIONS: Migrator = sqlx::migrate!();

/// Jede Tabelle mit `deleted_at` steht hier, sonst wird Gelöschtes nie aufgeräumt.
static TRASH: &[TrashKind] = &[TrashKind { key: "eintrag", label: "Eintrag", table: "entries", title: "title" }];

async fn build(config: KitConfig) -> anyhow::Result<(Kit, axum::Router, Nightly)> {
    let kit = Kit::init(config, &MIGRATIONS).await?;
    let nightly = Nightly::new(kit.clone()).trash(TRASH);
    let api = entries::routes(kit.clone())
        .merge(import_routes(kit.clone(), entries::Import))
        .merge(trash_routes(kit.clone(), TRASH))
        .merge(nightly.routes())
        .merge(account_routes(kit.clone(), env!("CARGO_PKG_VERSION")));
    let router = app::<Web>(&kit, api);
    Ok((kit, router, nightly))
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    init_logging();
    let (kit, router, nightly) = build(KitConfig::from_env("kit-template")?).await?;
    nightly.spawn();
    serve(&kit, router).await
}
