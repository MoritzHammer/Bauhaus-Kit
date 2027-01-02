mod entries;

use bauhaus_kit::{account_routes, app_with_ext, delete_account_routes, import_routes, serve, server::init_logging, trash_routes, Ext, Kit, KitConfig, Legal, Nightly, TrashKind};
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
    let legal = Legal::new(&kit, include_str!("legal.json"))?;
    let ext = entries::keys(Ext::new(kit.clone()), kit.clone()).open(legal.links());
    let api = entries::routes(kit.clone())
        .merge(import_routes(kit.clone(), entries::Import))
        .merge(trash_routes(kit.clone(), TRASH))
        .merge(nightly.routes())
        .merge(ext.routes())
        .merge(legal.routes())
        .merge(delete_account_routes(kit.clone(), |_, _| async { Ok(()) }))
        .merge(account_routes(kit.clone(), env!("CARGO_PKG_VERSION")));
    let router = app_with_ext::<Web>(&kit, api, ext);
    Ok((kit, router, nightly))
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    init_logging();
    let (kit, router, nightly) = build(KitConfig::from_env("kit-template")?).await?;
    nightly.spawn();
    serve(&kit, router).await
}
