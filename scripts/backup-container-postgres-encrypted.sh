#!/usr/bin/env bash
# Stream a local Docker PostgreSQL container's configured database to the same
# encrypted, fail-closed backup pipeline used for direct libpq connections.
# Usage: backup-container-postgres-encrypted.sh CONTAINER FINGERPRINT OUTPUT
set -euo pipefail
umask 077
if [[ $# -ne 3 || ! "$1" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]]; then
  echo 'Usage: backup-container-postgres-encrypted.sh CONTAINER FINGERPRINT OUTPUT' >&2
  exit 2
fi
container=$1
fingerprint=$2
output=$3
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cat > "$work/pg_dump" <<'SHIM'
#!/usr/bin/env bash
set -euo pipefail
# Do not allow the host's Docker context to redirect this operation.
exec env -u DOCKER_CONTEXT DOCKER_HOST=unix:///var/run/docker.sock \
  docker exec "$CF_BACKUP_CONTAINER" sh -c '
    unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS
    case "${POSTGRES_DB:-}" in ""|*[!A-Za-z0-9_.-]*) exit 2;; esac
    test -n "${POSTGRES_USER:-}" || exit 2
    exec pg_dump --no-password --host /var/run/postgresql --port 5432 \
      --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --format=custom
  '
SHIM
chmod 700 "$work/pg_dump"
# The shim uses the container's local Unix socket; the placeholder libpq
# variables satisfy the shared pipeline's explicit-configuration checks.
env -u PGHOSTADDR -u PGSERVICE -u PGSERVICEFILE -u PGOPTIONS \
  PATH="$work:$PATH" CF_BACKUP_CONTAINER="$container" \
  PGHOST=/var/run/postgresql PGPORT=5432 PGUSER=container PGDATABASE=container \
  "$root/scripts/backup-postgres-encrypted.sh" "$fingerprint" "$output"
