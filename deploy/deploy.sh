#!/bin/bash
set -euo pipefail
#
# Generic recurring deploy. Stack-agnostic: every stack-specific command
# (install / build / migrate / run) lives in deploy/envs/<env>.env.
#
# Usage: ./deploy/deploy.sh [env] [--force-render]
#   env             prod (default) | staging | any envs/<name>.env
#   --force-render  Re-render nginx/systemd templates even if they already
#                   exist, overwriting out-of-band edits (e.g. certbot's SSL
#                   block). Re-run certbot afterwards if you use this.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"

ENV_NAME="prod"
export FORCE_RENDER=0
for arg in "$@"; do
    case "$arg" in
        --force-render) FORCE_RENDER=1 ;;
        --*) die "Unknown flag: $arg" ;;
        *)   ENV_NAME="$arg" ;;
    esac
done

load_env "$ENV_NAME"

echo "========================================="
echo "${SERVICE_NAME} — ${ENV_NAME} deployment"
echo "  domain:  $DOMAIN"
echo "  app:     $APP_DIR"
echo "  www:     ${WWW_DIR:-<api-only>}"
echo "  port:    $PORT"
echo "  service: $SERVICE_NAME"
echo "========================================="
echo ""

# Sanity: warn if the checkout isn't where the env says it should be.
if [ "$(pwd)" != "$APP_DIR" ]; then
    warn "Warning: cwd ($(pwd)) does not match APP_DIR ($APP_DIR). Continuing."
fi

# Load any runtime managers that may not be on a non-interactive PATH.
export PYENV_ROOT="$HOME/.pyenv"
export PATH="$PYENV_ROOT/bin:$HOME/.local/bin:$PATH"
command -v pyenv &>/dev/null && eval "$(pyenv init -)"
# `set +u` around nvm: nvm.sh references unbound vars under `set -u`.
[ -s "$HOME/.nvm/nvm.sh" ] && { export NVM_DIR="$HOME/.nvm"; set +u; . "$HOME/.nvm/nvm.sh"; set -u; }

log "[1/7] Current commit:"
git --no-pager log -1 --oneline || true
echo ""

log "[2/7] Rendering systemd unit and nginx config..."
SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
NGINX_FILE="/etc/nginx/sites-available/${DOMAIN}.conf"
NGINX_LINK="/etc/nginx/sites-enabled/${DOMAIN}.conf"

render_to "${SCRIPT_DIR}/templates/systemd.service.template" "$SERVICE_FILE"
render_to "${SCRIPT_DIR}/${NGINX_TEMPLATE}" "$NGINX_FILE"
[ -L "$NGINX_LINK" ] || sudo ln -sf "$NGINX_FILE" "$NGINX_LINK"
sudo systemctl daemon-reload
sudo nginx -t

log "[3/7] Installing backend dependencies..."
cd "${BACKEND_PATH}"
run_if_set "backend install" "${BACKEND_INSTALL_CMD:-}"

log "[4/7] Running database migrations..."
run_if_set "migrations" "${MIGRATE_CMD:-}"
echo ""

if [ -n "${FRONTEND_DIR:-}" ]; then
    log "[5/7] Installing + building frontend..."
    cd "${FRONTEND_PATH}"
    run_if_set "frontend install" "${FRONTEND_INSTALL_CMD:-}"
    run_if_set "frontend build" "${FRONTEND_BUILD_CMD:-}"

    log "[6/7] Deploying frontend to ${WWW_DIR}..."
    sudo mkdir -p "$WWW_DIR"
    sudo rm -rf "${WWW_DIR:?}"/*
    sudo cp -r "${FRONTEND_DIST:-dist}"/* "$WWW_DIR/"
    sudo chown -R www-data:www-data "$WWW_DIR"
else
    log "[5/7] No FRONTEND_DIR set — skipping frontend build."
    log "[6/7] API-only deploy — nothing to copy to a webroot."
fi

log "[7/7] Reloading nginx and (re)starting backend..."
sudo systemctl reload nginx
sudo systemctl enable --now "$SERVICE_NAME"
sudo systemctl restart "$SERVICE_NAME"
sleep 2

if sudo systemctl is-active --quiet "$SERVICE_NAME"; then
    log "✓ Backend service $SERVICE_NAME is running"
else
    err "✗ Backend service $SERVICE_NAME failed to start"
    warn "Recent logs:"
    sudo journalctl -u "$SERVICE_NAME" -n 20 --no-pager
    exit 1
fi

echo ""
log "========================================="
log "Deployment complete — ${ENV_NAME}"
log "========================================="
echo "View logs:  sudo journalctl -u $SERVICE_NAME -f"
echo "URL:        https://$DOMAIN"
