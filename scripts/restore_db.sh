#!/usr/bin/env bash
# Restores one backup into PGDATABASE, replacing everything in it.
#
# The database is dropped (ending any open sessions), created empty, and the backup is restored
# into it, so the result equals the backup exactly. Stop backend and cleanup first (see README).
#
#   docker compose exec backup bash /scripts/restore_db.sh /backups/devcoach_YYYYMMDD_HHMMSS.dump --yes
set -euo pipefail

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) restore: $*" >&2; }
usage() {
  echo "usage: restore_db.sh BACKUP_FILE --yes   (replaces database ${PGDATABASE:-?})" >&2
  exit 2
}

file=""
confirmed=no
for arg in "$@"; do
  case $arg in
    --yes) confirmed=yes ;;
    -*) usage ;;
    *) [ -z "$file" ] || usage; file=$arg ;;
  esac
done
[ -n "$file" ] || usage
if [ "$confirmed" != yes ]; then
  log "refused: this replaces database ${PGDATABASE:-?}; add --yes to go ahead"
  exit 2
fi

# Check the file before anything is dropped.
if [ ! -f "$file" ] || ! pg_restore --list "$file" >/dev/null 2>&1; then
  log "failed: $file is missing or is not a backup pg_restore can read; nothing was changed"
  exit 1
fi

trap 'log "failed while restoring $file into ${PGDATABASE:-?}; the database may be incomplete, restore again"' ERR

log "started: $file into database ${PGDATABASE:-?} on ${PGHOST:-?}"
dropdb --force --if-exists --maintenance-db=postgres "$PGDATABASE"
createdb --maintenance-db=postgres "$PGDATABASE"
pg_restore --no-owner --exit-on-error --dbname="$PGDATABASE" "$file"
log "done: database ${PGDATABASE:-?} now matches $(basename "$file")"
