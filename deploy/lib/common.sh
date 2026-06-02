# shellcheck shell=bash
# Shared helpers for the deploy stencil. Sourced by setup.sh and deploy.sh.
# Not meant to be executed directly.

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log()   { echo -e "${GREEN}$*${NC}"; }
info()  { echo -e "${BLUE}$*${NC}"; }
warn()  { echo -e "${YELLOW}$*${NC}"; }
err()   { echo -e "${RED}$*${NC}" >&2; }
die()   { err "$*"; exit 1; }

# Resolve the directory this stencil lives in, regardless of where it's called from.
DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# --- env loading ----------------------------------------------------------
# Pick an env file from deploy/envs/<name>.env and export every var in it.
# Also exports DEPLOY_USER (the current OS user) for templates.
load_env() {
    local env_name="$1"
    local env_file="${DEPLOY_DIR}/envs/${env_name}.env"
    [ -f "$env_file" ] || die "Error: env file $env_file not found."
    # shellcheck disable=SC1090
    set -a; source "$env_file"; set +a
    export DEPLOY_USER="${USER}"
    ENV_NAME="$env_name"; export ENV_NAME
    # Derive absolute exec/paths so templates can reference them.
    export BACKEND_PATH="${APP_DIR}/${BACKEND_DIR}"
    # `if` (not `&&`) so an empty FRONTEND_DIR doesn't return 1 as the function's
    # last status and trip `set -e` in API-only mode.
    if [ -n "${FRONTEND_DIR:-}" ]; then
        export FRONTEND_PATH="${APP_DIR}/${FRONTEND_DIR}"
    fi
}

# --- template rendering ---------------------------------------------------
# Substitute ONLY our known placeholders, leaving e.g. nginx's $host intact.
# Usage: render_placeholders < src > dst
PLACEHOLDERS='${DOMAIN} ${APP_DIR} ${WWW_DIR} ${PORT} ${SERVICE_NAME}
${HTPASSWD_FILE} ${ENV_NAME} ${DEPLOY_USER} ${BACKEND_PATH} ${FRONTEND_PATH}
${EXEC_START} ${MAX_BODY_SIZE} ${PROXY_TIMEOUT}'

render_placeholders() {
    envsubst "$PLACEHOLDERS"
}

# Render a template to a root-owned destination, but skip if it already exists
# unless FORCE_RENDER=1. This protects out-of-band edits like certbot's SSL block.
render_to() {
    local src="$1" dst="$2"
    [ -f "$src" ] || die "Template not found: $src"
    if [ "${FORCE_RENDER:-0}" -ne 1 ] && sudo test -e "$dst"; then
        echo "  skip: $dst already exists (use --force-render to overwrite)"
        return
    fi
    render_placeholders < "$src" | sudo tee "$dst" > /dev/null
    echo "  render: $dst"
}

# Run a command string only if it is non-empty.
run_if_set() {
    local label="$1" cmd="$2"
    if [ -n "$cmd" ]; then
        info "  -> $cmd"
        eval "$cmd"
    else
        echo "  skip: $label (not configured)"
    fi
}
