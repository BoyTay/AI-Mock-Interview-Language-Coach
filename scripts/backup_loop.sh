#!/usr/bin/env bash
# The backup service's schedule: every hour, back up if the newest backup is older than
# BACKUP_INTERVAL_HOURS (or there is none). A machine that was off catches up soon after Docker starts.
#
# With BACKUP_LOOP_SOURCED=1 it only defines backup_is_due and run_check (used by test_backup.sh).
set -euo pipefail

BACKUP_DIR=${BACKUP_DIR:-/backups}
BACKUP_INTERVAL_HOURS=${BACKUP_INTERVAL_HOURS:-24}
BACKUP_CHECK_SECONDS=3600

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) backup-loop: $*" >&2; }

# True when no finished backup is newer than BACKUP_INTERVAL_HOURS. A .partial file never counts.
backup_is_due() {
  [ -z "$(find "$BACKUP_DIR" -maxdepth 1 -name 'devcoach_*.dump' -newermt "-${BACKUP_INTERVAL_HOURS} hours" 2>/dev/null)" ]
}

# Backs up when due. A failed backup is logged and retried at the next check; this never fails.
run_check() {
  if backup_is_due; then
    bash /scripts/backup_db.sh >/dev/null || log "failed: will try again in $((BACKUP_CHECK_SECONDS / 60)) minutes"
  fi
  return 0
}

[ "${BACKUP_LOOP_SOURCED:-0}" = 1 ] && return 0

sleeper=""
trap '[ -n "$sleeper" ] && kill "$sleeper" 2>/dev/null; log "stopped"; exit 0' TERM INT

log "started: backing up when the newest backup is over ${BACKUP_INTERVAL_HOURS}h old, checking every $((BACKUP_CHECK_SECONDS / 60)) minutes"
while true; do
  run_check
  sleep "$BACKUP_CHECK_SECONDS" &
  sleeper=$!
  wait "$sleeper" || true
done
