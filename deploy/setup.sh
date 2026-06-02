#!/bin/bash
set -euo pipefail
#
# One-time server bootstrap. Installs system packages and the runtime managers
# named in RUNTIMES, then hands off to deploy.sh for the first build + start.
#
# Usage: ./deploy/setup.sh [env]   (env defaults to prod)
#
# Idempotent: safe to re-run; each step skips work that's already done.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"

ENV_NAME="${1:-prod}"
load_env "$ENV_NAME"

echo "========================================="
echo "${SERVICE_NAME} — initial server setup (${ENV_NAME})"
echo "  runtimes: ${RUNTIMES:-none}"
echo "========================================="
echo ""

log "[1/6] Installing base system packages..."
sudo apt-get update
sudo apt-get install -y build-essential curl wget git nginx apache2-utils gettext-base

install_python() {
    log "[runtime] Python via pyenv (${PYTHON_VERSION:-3.12.0})..."
    sudo apt-get install -y libssl-dev zlib1g-dev libbz2-dev libreadline-dev \
        libsqlite3-dev llvm libncurses5-dev xz-utils tk-dev libffi-dev liblzma-dev
    export PYENV_ROOT="$HOME/.pyenv"
    export PATH="$PYENV_ROOT/bin:$HOME/.local/bin:$PATH"
    if [ ! -d "$HOME/.pyenv" ]; then
        curl -fsSL https://pyenv.run | bash
        cat >> ~/.bashrc <<'EOF'

# Pyenv
export PYENV_ROOT="$HOME/.pyenv"
export PATH="$PYENV_ROOT/bin:$PATH"
eval "$(pyenv init -)"
EOF
    fi
    eval "$(pyenv init -)"
    local pv="${PYTHON_VERSION:-3.12.0}"
    pyenv versions --bare | grep -qx "$pv" || pyenv install "$pv"
    ( cd "$APP_DIR" && pyenv local "$pv" )

    if ! command -v poetry &>/dev/null; then
        log "[runtime] Installing Poetry..."
        curl -sSL https://install.python-poetry.org | python3 -
        echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
        export PATH="$HOME/.local/bin:$PATH"
    fi
    poetry config virtualenvs.in-project true
}

install_node() {
    log "[runtime] Node via nvm..."
    export NVM_DIR="$HOME/.nvm"
    if [ ! -d "$NVM_DIR" ]; then
        curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
    fi
    # nvm.sh references unbound vars (e.g. PROVIDED_VERSION); relax `set -u`
    # around sourcing + nvm commands, then restore it.
    set +u
    # shellcheck disable=SC1091
    [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
    if [ -f "${FRONTEND_PATH:-$APP_DIR}/.nvmrc" ]; then
        ( cd "${FRONTEND_PATH:-$APP_DIR}" && nvm install && nvm use )
    else
        nvm install --lts && nvm use --lts
    fi
    set -u
    info "  node $(node --version)"
}

install_go() {
    log "[runtime] Go..."
    sudo apt-get install -y golang-go
    info "  $(go version)"
}

log "[2/6] Installing runtimes..."
for rt in ${RUNTIMES:-}; do
    case "$rt" in
        python) install_python ;;
        node)   install_node ;;
        go)     install_go ;;
        *)      warn "  unknown runtime '$rt' — skipping" ;;
    esac
done

log "[3/6] Webroot..."
if [ -n "${FRONTEND_DIR:-}" ]; then
    sudo mkdir -p "$WWW_DIR"
    sudo chown www-data:www-data "$WWW_DIR"
    echo "  $WWW_DIR ready"
else
    echo "  API-only (no FRONTEND_DIR) — skipping webroot"
fi

log "[4/6] HTTP Basic Auth..."
if [ -n "${HTPASSWD_FILE:-}" ]; then
    if sudo test -f "$HTPASSWD_FILE"; then
        echo "  $HTPASSWD_FILE already exists — leaving it alone"
    else
        warn "  Enter a username for HTTP Basic Auth on ${DOMAIN}:"
        read -r BASIC_USER
        sudo htpasswd -c "$HTPASSWD_FILE" "$BASIC_USER"
    fi
else
    echo "  HTPASSWD_FILE empty — Basic Auth disabled"
fi

log "[5/6] First deploy (renders configs, installs, builds, starts service)..."
export FORCE_RENDER=0
"${SCRIPT_DIR}/deploy.sh" "$ENV_NAME"

log "[6/6] Next steps"
echo ""
echo "  1. Ensure DNS for $DOMAIN points to this server."
echo "  2. Issue a TLS certificate:"
echo "       sudo certbot --nginx -d $DOMAIN"
echo "  3. Verify:"
echo "       curl https://$DOMAIN/health"
echo "       sudo systemctl status $SERVICE_NAME"
echo ""
log "Setup complete — ${ENV_NAME}"
