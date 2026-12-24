# Kit-Vorlage

Selbst gehostete App auf Basis des Bauhaus-Kits: Rust, SQLite und Vanilla-JS in einem Programm.

```bash
AUTH_MODE=none DATA_DIR=./data cargo run   # http://127.0.0.1:8080
```

Auf dem Server: `.env.example` nach `.env` kopieren, anpassen, `docker compose up -d`. Der Reverse Proxy leitet mit Authelia weiter und muss `Remote-User` selbst setzen. Für `/api/` sollte er bei abgelaufener Sitzung 401 antworten statt umzuleiten. „Cache Assets“ im Nginx Proxy Manager ausgeschaltet lassen, sonst bleiben Icons nach einem Update bis zu einem Tag alt.
