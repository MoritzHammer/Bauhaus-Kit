use std::{env, path::PathBuf};

use anyhow::{bail, Context};
use chrono::NaiveTime;
use ipnet::IpNet;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AuthMode {
    /// Vertraut den Kopfzeilen von Authelia, aber nur aus `TRUSTED_PROXIES`.
    Authelia,
    /// Ein Nutzer ohne Anmeldung, nur für lokale Tests.
    None,
}

#[derive(Debug, Clone)]
pub struct KitConfig {
    pub app: &'static str,
    pub bind_addr: String,
    pub data_dir: PathBuf,
    pub auth_mode: AuthMode,
    pub trusted_proxies: Vec<IpNet>,
    pub default_user: String,
    /// Name des Admins aus `ADMIN_USER`. Leer: niemand sieht die Verwaltung.
    pub admin_user: String,
    /// `LOGOUT_URL`, falls die Anmeldung nicht unter `auth.<Domain>` liegt.
    pub logout_url: Option<String>,
    /// Uhrzeit der nächtlichen Aufgaben aus `NIGHTLY_TIME` (Ortszeit, sonst 03:30). `None` bei `off`.
    pub nightly_time: Option<NaiveTime>,
    /// Weitere erlaubte Bildquellen für die CSP, z. B. `https://image.example.org`.
    pub img_sources: Vec<&'static str>,
    /// Für Bestandsapps: Die Tabelle `users` legt eine Migration der App an, das Kit legt sie dann nicht vorher an.
    pub own_users_table: bool,
}

/// Umgebungsvariable ohne Leerraum; leer zählt als nicht gesetzt.
pub fn var(name: &str) -> Option<String> {
    env::var(name).ok().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

pub fn parse_proxies(raw: &str) -> anyhow::Result<Vec<IpNet>> {
    raw.split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| {
            s.parse::<IpNet>()
                .or_else(|_| s.parse::<std::net::IpAddr>().map(IpNet::from))
                .with_context(|| format!("TRUSTED_PROXIES: '{s}' ist keine IP-Adresse und kein Netz."))
        })
        .collect()
}

pub fn parse_nightly(raw: &str) -> anyhow::Result<Option<NaiveTime>> {
    if raw.eq_ignore_ascii_case("off") {
        return Ok(None);
    }
    NaiveTime::parse_from_str(raw, "%H:%M")
        .map(Some)
        .with_context(|| format!("NIGHTLY_TIME muss eine Uhrzeit wie 03:30 oder 'off' sein, erhalten: '{raw}'"))
}

impl KitConfig {
    pub fn from_env(app: &'static str) -> anyhow::Result<Self> {
        let auth_mode = match var("AUTH_MODE").as_deref().unwrap_or("authelia") {
            "authelia" => AuthMode::Authelia,
            "none" => AuthMode::None,
            other => bail!("AUTH_MODE muss 'authelia' oder 'none' sein, erhalten: '{other}'"),
        };
        let trusted_proxies = parse_proxies(&var("TRUSTED_PROXIES").unwrap_or_default())?;
        if auth_mode == AuthMode::Authelia {
            if trusted_proxies.is_empty() {
                bail!("AUTH_MODE=authelia braucht TRUSTED_PROXIES, z. B. 172.18.0.2/32.");
            }
            if trusted_proxies.iter().any(|n| n.prefix_len() == 0) {
                bail!("TRUSTED_PROXIES darf kein offenes Netz (/0) enthalten, sonst lässt sich die Anmeldung fälschen.");
            }
        }
        Ok(Self {
            app,
            bind_addr: var("BIND_ADDR").unwrap_or_else(|| "0.0.0.0:8080".into()),
            data_dir: PathBuf::from(var("DATA_DIR").unwrap_or_else(|| "/data".into())),
            auth_mode,
            trusted_proxies,
            default_user: var("DEFAULT_USER").unwrap_or_else(|| "local".into()),
            admin_user: var("ADMIN_USER").unwrap_or_default(),
            logout_url: var("LOGOUT_URL"),
            nightly_time: parse_nightly(&var("NIGHTLY_TIME").unwrap_or_else(|| "03:30".into()))?,
            img_sources: Vec::new(),
            own_users_table: false,
        })
    }

    /// Ohne Anmeldung gibt es nur einen Nutzer, der darf alles.
    pub fn is_admin(&self, username: &str) -> bool {
        let admin = self.admin_user.trim();
        self.auth_mode == AuthMode::None || (!admin.is_empty() && admin.eq_ignore_ascii_case(username))
    }

    pub fn db_path(&self) -> PathBuf {
        self.data_dir.join(format!("{}.sqlite", self.app))
    }

    pub fn backups_dir(&self) -> PathBuf {
        self.data_dir.join("backups")
    }
}
