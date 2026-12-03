#!/usr/bin/env bash
# The backup service's schedule: every hour, back up if the newest backup is older than
# BACKUP_INTERVAL_HOURS (or there is none). A machine that was off catches up soon after Docker starts.
#
# With BACKUP_LOOP_SOURCED=1 it only defines backup_is_due and run_check (used by test_backup.sh).
set -euo pipefail

BACKUP_DIR=${BACKUP_DIR:-/backups}
BACKUP_INTERVAL_HOURS=${BACKUP_INTERVAL_HOURS:-24}
BACKUP_CHECK_SECONDS=3600
# After a failed backup (often: Postgres still starting when Docker Desktop comes up), try again sooner.
BACKUP_RETRY_SECONDS=300
NEXT_CHECK_SECONDS=$BACKUP_CHECK_SECONDS

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) backup-loop: $*" >&2; }

# A typo such as "24h" would otherwise make every check "due" and shrink the kept history to hours.
if ! [[ $BACKUP_INTERVAL_HOURS =~ ^[1-9][0-9]*$ ]]; then
  log "failed: BACKUP_INTERVAL_HOURS must be a whole number of hours (got '$BACKUP_INTERVAL_HOURS'); using 24"
  BACKUP_INTERVAL_HOURS=24
fi

# True when no finished backup is newer than BACKUP_INTERVAL_HOURS. A .partial file never counts.
backup_is_due() {
  [ -z "$(find "$BACKUP_DIR" -maxdepth 1 -name 'devcoach_*.dump' -newermt "-${BACKUP_INTERVAL_HOURS} hours")" ]
}

# Backs up when due and sets NEXT_CHECK_SECONDS: an hour, or 5 minutes after a failed backup.
# It never fails, so the loop keeps running.
run_check() {
  NEXT_CHECK_SECONDS=$BACKUP_CHECK_SECONDS
  if backup_is_due; then
    if ! bash /scripts/backup_db.sh >/dev/null; then
      NEXT_CHECK_SECONDS=$BACKUP_RETRY_SECONDS
      log "failed: will try again in $((NEXT_CHECK_SECONDS / 60)) minutes"
    fi
  fi
  return 0
}

[ "${BACKUP_LOOP_SOURCED:-0}" = 1 ] && return 0

sleeper=""
trap '[ -n "$sleeper" ] && kill "$sleeper" 2>/dev/null; log "stopped"; exit 0' TERM INT

log "started: backing up when the newest backup is over ${BACKUP_INTERVAL_HOURS}h old, checking every $((BACKUP_CHECK_SECONDS / 60)) minutes"
while true; do
  run_check
  sleep "$NEXT_CHECK_SECONDS" &
  sleeper=$!
  wait "$sleeper" || true
done
