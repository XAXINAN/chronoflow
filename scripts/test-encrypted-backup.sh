#!/usr/bin/env bash
# Exercise backup encryption and fail-closed behavior without a real database.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
cleanup() {
  GNUPGHOME="$work/gnupg" gpgconf --kill gpg-agent >/dev/null 2>&1 || true
  rm -rf -- "$work"
}
trap cleanup EXIT
chmod 700 "$work"
mkdir -m 700 "$work/gnupg" "$work/bin"
export GNUPGHOME="$work/gnupg"
gpg --no-options --batch --pinentry-mode loopback --passphrase '' \
  --quick-generate-key 'Disposable Backup Test <backup@example.invalid>' rsa2048 encr 1d >/dev/null 2>&1
key=$(gpg --no-options --batch --with-colons --fingerprint |
  awk -F: '$1 == "fpr" && !seen {print $10; seen=1}')
gpg --no-options --batch --pinentry-mode loopback --passphrase '' \
  --quick-generate-key 'Unintended Recipient <other@example.invalid>' rsa2048 encr 1d >/dev/null 2>&1
other=$(gpg --no-options --batch --with-colons --fingerprint 'other@example.invalid' |
  awk -F: '$1 == "fpr" && !seen {print $10; seen=1}')
printf 'encrypt-to %s\n' "$other" > "$GNUPGHOME/gpg.conf"

cat >"$work/bin/pg_dump" <<'EOF'
#!/usr/bin/env bash
if [[ "$PGDATABASE" == 'failing_test' ]]; then
  printf 'partial fake dump'
  exit 1
fi
printf 'test-only private data'
EOF
chmod +x "$work/bin/pg_dump"
cat >"$work/bin/docker" <<'EOF'
#!/usr/bin/env bash
[[ "${DOCKER_HOST:-}" == unix:///var/run/docker.sock && -z "${DOCKER_CONTEXT:-}" ]] || exit 1
[[ "$1" == exec ]] || exit 1
if [[ "$2" == failing_container ]]; then printf 'partial fake dump'; exit 1; fi
[[ "$2" == backup_container ]] || exit 1
printf 'container-only private data'
EOF
chmod +x "$work/bin/docker"
export PATH="$work/bin:$PATH" PGHOST=127.0.0.1 PGPORT=5432 PGUSER=isolated PGDATABASE=backup_test
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS || true

"$root/scripts/backup-postgres-encrypted.sh" "$key" "$work/backup.gpg" >/dev/null
[[ $(stat -c '%a' "$work/backup.gpg") == 600 ]]
if grep -aFq 'test-only private data' "$work/backup.gpg"; then
  echo 'Backup contains plaintext' >&2; exit 1
fi
actual=$(gpg --no-options --batch --decrypt "$work/backup.gpg" 2>/dev/null)
[[ "$actual" == 'test-only private data' ]]
packet_count=$(gpg --no-options --batch --list-packets "$work/backup.gpg" 2>/dev/null | grep -c '^:pubkey enc packet:')
[[ "$packet_count" == 1 ]] || { echo 'Unexpected additional backup recipient' >&2; exit 1; }

if "$root/scripts/backup-postgres-encrypted.sh" "$key" "$work/backup.gpg" >/dev/null 2>&1; then
  echo 'Existing backup was unexpectedly overwritten' >&2; exit 1
fi
if PGDATABASE=failing_test "$root/scripts/backup-postgres-encrypted.sh" "$key" "$work/failed.gpg" >/dev/null 2>&1; then
  echo 'Failed dump was unexpectedly published' >&2; exit 1
fi
[[ ! -e "$work/failed.gpg" ]]
if compgen -G "$work/.failed.gpg.partial.*" >/dev/null; then
  echo 'Failed backup left a temporary file' >&2; exit 1
fi
if "$root/scripts/backup-postgres-encrypted.sh" 0000000000000000000000000000000000000000 "$work/unknown.gpg" >/dev/null 2>&1; then
  echo 'Unknown recipient was unexpectedly accepted' >&2; exit 1
fi
if PGHOST=remote.example PGSSLMODE=disable "$root/scripts/backup-postgres-encrypted.sh" "$key" "$work/insecure.gpg" >/dev/null 2>&1; then
  echo 'Insecure remote connection was unexpectedly accepted' >&2; exit 1
fi
DOCKER_CONTEXT=untrusted "$root/scripts/backup-container-postgres-encrypted.sh" backup_container "$key" "$work/container.gpg" >/dev/null
[[ $(gpg --no-options --batch --decrypt "$work/container.gpg" 2>/dev/null) == 'container-only private data' ]]
if "$root/scripts/backup-container-postgres-encrypted.sh" failing_container "$key" "$work/container-failed.gpg" >/dev/null 2>&1; then
  echo 'Failed container dump was unexpectedly published' >&2; exit 1
fi
[[ ! -e "$work/container-failed.gpg" ]]
if compgen -G "$work/.container-failed.gpg.partial.*" >/dev/null; then
  echo 'Failed container backup left a temporary file' >&2; exit 1
fi
printf 'Encrypted backup checks passed\n'
