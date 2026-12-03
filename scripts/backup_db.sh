#!/usr/bin/env bash
# One backup of the database, then rotation.
#
# Writes BACKUP_DIR/devcoach_YYYYMMDD_HHMMSS.dump (UTC, pg_dump custom format, compressed)
# and keeps the newest BACKUP_KEEP of them. Prints the new file's path as its last stdout line.
#
# Connection: the libpq variables PGHOST, PGUSER, PGPASSWORD and PGDATABASE. Nothing here
# passes the password as an argument or prints the environment.
#
#   docker compose exec backup bash /scripts/backup_db.sh
set -euo pipefail

BACKUP_DIR=${BACKUP_DIR:-/backups}
BACKUP_KEEP=${BACKUP_KEEP:-7}

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) backup: $*" >&2; }

if ! [[ $BACKUP_KEEP =~ ^[1-9][0-9]*$ ]]; then
  log "failed: BACKUP_KEEP must be a whole number of at least 1"
  exit 2
fi

mkdir -p "$BACKUP_DIR"

# One run at a time: a manual run and the scheduled one must not rotate each other's files away.
exec 9>"$BACKUP_DIR/.backup.lock"
flock 9

# Leftovers from a run that was killed half-way.
rm -f "$BACKUP_DIR"/devcoach_*.dump.partial

name=devcoach_$(date -u +%Y%m%d_%H%M%S).dump
while [ -e "$BACKUP_DIR/$name" ]; do
  sleep 1
  name=devcoach_$(date -u +%Y%m%d_%H%M%S).dump
done
final="$BACKUP_DIR/$name"
partial="$final.partial"

trap 'rm -f "$partial"; log "failed: no backup written (database ${PGDATABASE:-?} on ${PGHOST:-?})"' ERR

log "started: database ${PGDATABASE:-?} on ${PGHOST:-?}"
pg_dump --format=custom --file="$partial"
# Only a file pg_restore can read counts as a backup.
pg_restore --list "$partial" >/dev/null
mv "$partial" "$final"
log "written: $final ($(du -h "$final" | cut -f1))"

trap - ERR

old=$(find "$BACKUP_DIR" -maxdepth 1 -name 'devcoach_*.dump' | sort -r | tail -n +$((BACKUP_KEEP + 1)))
if [ -n "$old" ]; then
  while IFS= read -r file; do
    rm -f -- "$file"
    log "rotated: deleted $(basename "$file")"
  done <<<"$old"
fi

echo "$final"
