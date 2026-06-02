# Deploy stencil

A reusable, stack-agnostic deployment strategy for single-VPS services behind
nginx + systemd. Drop this `deploy/` directory into any project, fill in an env
file, and you get the same workflow we use for `gastos.galileopy.com`:

```
Internet → nginx (443/80) → static SPA files (WWW_DIR)        [optional]
                          → reverse proxy /api → backend (systemd on :PORT)
```

The scripts never hard-code a stack. Every stack-specific command (install,
build, migrate, run) lives in `envs/<env>.env`, so the same `deploy.sh` works
for Flask/Poetry, Node/Express, Go, etc.

## Layout

```
deploy/
├── setup.sh                  # one-time server bootstrap (run once per env)
├── deploy.sh                 # recurring deploy (run on every release)
├── lib/common.sh             # shared helpers (env loading, template render)
├── envs/
│   ├── example.env           # fully-commented reference of every variable
│   ├── prod.env              # production config
│   └── staging.env           # staging config (isolated dir/port/unit/auth)
└── templates/
    ├── systemd.service.template   # generic backend unit
    ├── nginx-spa.template.conf    # SPA + /api reverse proxy
    └── nginx-api.template.conf    # API-only reverse proxy (no frontend)
```

## Adapting to a new project

1. Copy this whole `deploy/` directory into the project root.
2. `cp envs/example.env envs/prod.env` and edit it. The values that matter most:
   - `DOMAIN`, `APP_DIR`, `WWW_DIR`, `SERVICE_NAME`, `PORT`
   - `BACKEND_INSTALL_CMD`, `MIGRATE_CMD`, `EXEC_START`
   - `FRONTEND_*` (or leave `FRONTEND_DIR` empty for an API-only service and set
     `NGINX_TEMPLATE=templates/nginx-api.template.conf`)
   - `RUNTIMES` — which toolchains `setup.sh` installs (`python`, `node`, `go`)
3. Commit. The checkout lives at `APP_DIR` on the server.

### Per-stack `EXEC_START` / install examples

| Stack | `BACKEND_INSTALL_CMD` | `EXEC_START` |
|-------|----------------------|--------------|
| Flask + Poetry | `poetry install --without dev` | `${APP_DIR}/backend/.venv/bin/python app.py` |
| Node + Express | `npm ci --omit=dev` | `/usr/bin/node ${APP_DIR}/backend/server.js` |
| Go (prebuilt) | `go build -o bin/app ./...` | `${APP_DIR}/backend/bin/app` |

`${APP_DIR}` inside an env value is expanded at template-render time.

## First deploy (run once on the server)

```bash
git clone <repo-url> <APP_DIR>
cd <APP_DIR>
./deploy/setup.sh prod        # installs runtimes, nginx, htpasswd, then first deploy
sudo certbot --nginx -d <DOMAIN>   # issue TLS (first run is http-only)
sudo systemctl reload nginx
```

`setup.sh` is idempotent — re-running it skips anything already installed.

## Recurring deploys

```bash
cd <APP_DIR>
git pull
./deploy/deploy.sh prod       # default env is prod; pass 'staging' etc. for others
```

What `deploy.sh` does:

1. Renders the systemd unit + nginx config **only if missing** (protects
   certbot's SSL edits). Use `--force-render` to overwrite and re-run certbot.
2. Backend: `BACKEND_INSTALL_CMD` then `MIGRATE_CMD`.
3. Frontend (if `FRONTEND_DIR` set): install, build, sync `dist` → `WWW_DIR`.
4. Reloads nginx, restarts the service, and verifies it came up (tails journal
   logs and exits non-zero on failure).

## Multiple environments on one box

Add `envs/staging.env` with an isolated `APP_DIR`, `PORT`, `SERVICE_NAME`,
`WWW_DIR`, and `HTPASSWD_FILE` (see the provided `staging.env`). Each env owns a
separate checkout, venv/node_modules, DB file, and systemd unit, so restarting
one never touches the other. Day-to-day: `./deploy/deploy.sh staging`.

## How template rendering stays safe

`lib/common.sh` substitutes only an explicit allowlist of `${...}` placeholders
via `envsubst`, so nginx runtime variables (`$host`, `$server_name`,
`$proxy_add_x_forwarded_for`, …) pass through untouched. Generated files are
written root-owned to `/etc/nginx/...` and `/etc/systemd/system/...`.

## Common operations

```bash
sudo systemctl status <SERVICE_NAME>
sudo journalctl -u <SERVICE_NAME> -f
curl https://<DOMAIN>/health           # nginx-level liveness
curl -u user https://<DOMAIN>/api/health
sudo htpasswd /etc/nginx/.htpasswd <user>   # manage Basic Auth users
```
