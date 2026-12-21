#!/usr/bin/env bash
# Stream a PostgreSQL custom-format backup directly into public-key encryption.
# Usage: backup-postgres-encrypted.sh RECIPIENT_PRIMARY_FINGERPRINT OUTPUT_FILE
# PGHOST, PGPORT, PGUSER, PGDATABASE and a protected libpq credential source
# (for example PGPASSFILE) must be configured by the operator.
set -euo pipefail
umask 077

if [[ $# -ne 2 ]]; then
  echo 'Usage: backup-postgres-encrypted.sh RECIPIENT_PRIMARY_FINGERPRINT OUTPUT_FILE' >&2
  exit 2
fi
recipient=${1^^}
output=$2
if [[ ! "$recipient" =~ ^([0-9A-F]{40}|[0-9A-F]{64})$ ]]; then
  echo 'Recipient must be the full verified primary-key fingerprint.' >&2
  exit 2
fi
for name in PGHOST PGPORT PGUSER PGDATABASE; do
  if [[ -z "${!name:-}" ]]; then echo "$name must be set explicitly." >&2; exit 2; fi
done
if [[ -n "${PGHOSTADDR:-}" || -n "${PGSERVICE:-}" || -n "${PGSERVICEFILE:-}" || -n "${PGOPTIONS:-}" ]]; then
  echo 'PGHOSTADDR, PGSERVICE, PGSERVICEFILE and PGOPTIONS are not accepted.' >&2
  exit 2
fi
if [[ "$PGHOST" == *,* || "$PGHOST" =~ [[:space:]] ]]; then
  echo 'PGHOST must identify one host or one local socket directory.' >&2
  exit 2
fi
case "$PGHOST" in
  localhost|127.0.0.1|::1|/*) ;;
  *)
    if [[ "${PGSSLMODE:-}" != 'verify-full' ]]; then
      echo 'Remote database backups require PGSSLMODE=verify-full and a trusted server certificate.' >&2
      exit 2
    fi
    ;;
esac
if [[ ! "$PGPORT" =~ ^[0-9]{1,5}$ ]] || (( 10#$PGPORT < 1 || 10#$PGPORT > 65535 )); then
  echo 'PGPORT is invalid.' >&2
  exit 2
fi
if [[ ! "$PGDATABASE" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]*$ ]]; then
  echo 'PGDATABASE must be a database name, not a connection string.' >&2
  exit 2
fi
if [[ -e "$output" || -L "$output" ]]; then
  echo 'Refusing to overwrite an existing backup.' >&2
  exit 2
fi

# A full fingerprint must be authenticated out of band before it reaches this
# script. Disable automatic key retrieval so lookup cannot fetch a new key.
if ! fingerprint=$(gpg --no-options --batch --no-auto-key-locate --with-colons --fingerprint "$recipient" 2>/dev/null |
  awk -F: '$1 == "fpr" && !seen { print toupper($10); seen=1 }'); then
  echo 'Unable to find the recipient in the local public keyring.' >&2
  exit 2
fi
if [[ "$fingerprint" != "$recipient" ]]; then
  echo 'Recipient fingerprint does not match a local primary public key.' >&2
  exit 2
fi

directory=$(dirname -- "$output")
base=$(basename -- "$output")
if [[ ! -d "$directory" || "$base" == '.' || "$base" == '..' ]]; then
  echo 'Backup output directory must already exist.' >&2
  exit 2
fi
partial=$(mktemp "$directory/.${base}.partial.XXXXXXXX")
trap 'rm -f -- "$partial"' EXIT

# pipefail prevents a successful encryption of a failed/partial pg_dump from
# being published as a completed backup. GPG receives only the pinned key.
pg_dump --no-password --host "$PGHOST" --port "$PGPORT" --username "$PGUSER" \
  --dbname "$PGDATABASE" --format=custom |
  gpg --no-options --batch --yes --no-auto-key-locate --trust-model always \
    --encrypt --recipient "$recipient" --output "$partial"

# Hard-link publication is atomic and fails if the target appeared meanwhile.
ln -T -- "$partial" "$output"
rm -- "$partial"
trap - EXIT
printf 'Encrypted PostgreSQL backup created: %s\n' "$output"
