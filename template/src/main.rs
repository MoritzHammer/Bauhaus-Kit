mod entries;

use bauhaus_kit::{account_routes, app, serve, server::init_logging, Kit, KitConfig};
use sqlx::migrate::Migrator;

#[derive(rust_embed::RustEmbed)]
#[folder = "web/"]
struct Web;

static MIGRATIONS: Migrator = sqlx::migrate!();

async fn build(config: KitConfig) -> anyhow::Result<(Kit, axum::Router)> {
    let kit = Kit::init(config, &MIGRATIONS).await?;
    let api = entries::routes(kit.clone()).merge(account_routes(kit.clone(), env!("CARGO_PKG_VERSION")));
    let router = app::<Web>(&kit, api);
    Ok((kit, router))
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    init_logging();
    let (kit, router) = build(KitConfig::from_env("kit-template")?).await?;
    serve(&kit, router).await
}
