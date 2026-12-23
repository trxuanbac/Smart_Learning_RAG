#!/usr/bin/env bash
# Deploy one commit on the production server. Run from the server's git checkout
# (the directory that holds .env.production), normally by .github/workflows/cd.yml:
#
#   scripts/deploy_production.sh <commit-sha> <backend-image> <frontend-image>
#
# If REGISTRY_USER is set, a registry token is read from stdin for `docker login`.
# Encrypted offline Compose backups are enabled by default (pauses app services).
#
# Steps: checkout -> pull images -> preflight -> (backup) -> up -> wait healthy.
# On failure after `up`, the previous commit and images are restored.
set -euo pipefail

SHA=${1:?commit sha}
BACKEND_IMAGE=${2:?backend image}
FRONTEND_IMAGE=${3:?frontend image}
REGISTRY=${REGISTRY:-ghcr.io}
ENV_FILE=.env.production
STATE_DIR=.deploy
COMPOSE=(docker compose --env-file "$ENV_FILE" -f docker-compose.production.yml)

log() { printf '[deploy] %s\n' "$*"; }

[ -f "$ENV_FILE" ] || { log "missing $ENV_FILE in $(pwd); create it with backend/scripts/prepare_production.py"; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { log "tracked files changed on server; refusing to deploy"; exit 1; }
mkdir -p "$STATE_DIR" && chmod 700 "$STATE_DIR"

if [ -n "${REGISTRY_USER:-}" ]; then
  docker login "$REGISTRY" -u "$REGISTRY_USER" --password-stdin >/dev/null
fi

previous_sha=$(git rev-parse HEAD)
previous_env="$STATE_DIR/current.env"

up() { # <backend-image> <frontend-image>
  BACKEND_IMAGE=$1 FRONTEND_IMAGE=$2 "${COMPOSE[@]}" up -d --no-build --remove-orphans
}

wait_healthy() {
  local deadline=$((SECONDS + ${HEALTH_TIMEOUT:-300})) service id status
  local services
  services=$("${COMPOSE[@]}" config --services) || return 1
  for service in postgres office backend frontend gateway; do
    # Rollback may select an older revision without a dedicated Office service.
    if [ "$service" = office ] && ! grep -qx office <<<"$services"; then continue; fi
    while :; do
      id=$("${COMPOSE[@]}" ps -q "$service")
      status=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || echo missing)
      case "$status" in
        healthy|running) break ;;
        unhealthy|exited|dead|missing) [ "$SECONDS" -lt "$deadline" ] || { log "$service is $status"; return 1; } ;;
      esac
      [ "$SECONDS" -lt "$deadline" ] || { log "$service not healthy after timeout ($status)"; return 1; }
      sleep 5
    done
    log "$service: $status"
  done
}

log "checking out $SHA (was $previous_sha)"
git fetch --quiet origin "$SHA"
git checkout --quiet --detach "$SHA"

log "pulling images"
docker pull --quiet "$BACKEND_IMAGE"
docker pull --quiet "$FRONTEND_IMAGE"

log "preflight check of $ENV_FILE"
docker run --rm --user "$(id -u):$(id -g)" \
  -v "$(pwd)/$ENV_FILE:/check/.env.production:ro" \
  "$BACKEND_IMAGE" python scripts/check_production.py --env-file /check/.env.production --skip-docker \
  || { log "preflight failed; nothing restarted"; git checkout --quiet --detach "$previous_sha"; exit 1; }

case "${BACKUP_BEFORE_DEPLOY:-1}" in
  1)
    existing=$("${COMPOSE[@]}" ps --all --quiet backend)
    if [ -n "$existing" ]; then
      log "encrypted offline backup before deploy"
      (umask 077 && python3 backend/scripts/backup_compose.py --stop-services \
        --age-recipient-file "$STATE_DIR/backup-recipient.txt") || {
        log "backup failed; migration cancelled"
        git checkout --quiet --detach "$previous_sha"
        exit 1
      }
    fi ;;
  0) log "WARNING: operator explicitly disabled the deployment backup" ;;
  *) log "BACKUP_BEFORE_DEPLOY must be 0 or 1"; exit 1 ;;
esac

log "starting new version"
if up "$BACKEND_IMAGE" "$FRONTEND_IMAGE" && wait_healthy; then
  printf 'SHA=%s\nBACKEND_IMAGE=%s\nFRONTEND_IMAGE=%s\n' "$SHA" "$BACKEND_IMAGE" "$FRONTEND_IMAGE" > "$previous_env"
  docker image prune --force --filter "until=168h" >/dev/null || true
  log "deployed $SHA"
  exit 0
fi

log "new version unhealthy; rolling back"
git checkout --quiet --detach "$previous_sha"
if [ -f "$previous_env" ]; then
  # shellcheck disable=SC1090
  . "$previous_env"
  up "$BACKEND_IMAGE" "$FRONTEND_IMAGE" && wait_healthy && log "rolled back to $SHA" || log "rollback also failed: check '${COMPOSE[*]} logs'"
else
  log "no previous CD deployment recorded; check '${COMPOSE[*]} logs'"
fi
exit 1
