#!/usr/bin/env bash
# Checks backup_db.sh, restore_db.sh and backup_loop.sh against a scratch database.
# It never touches the real database or ./backups.
#
#   docker compose run --rm --entrypoint bash backup /scripts/test_backup.sh
#
# Not `set -e`: one failing check must not stop the others. Exit status = number of failed checks.
set -uo pipefail

SCRATCH_DB=devcoach_backup_test
# Point every client tool at the scratch database before anything else runs.
export PGDATABASE=$SCRATCH_DB
LOG=$(mktemp)          # everything the scripts print, for the password check
FAILURES=0

pass() { echo "PASS $1"; }
fail() {
  echo "FAIL $1: $2"
  FAILURES=$((FAILURES + 1))
}

sql() { psql -qtAX -v ON_ERROR_STOP=1 -c "$1"; }

# A fresh scratch database with a known table, and an empty backup folder.
setup_scratch() {
  export PGDATABASE=$SCRATCH_DB BACKUP_KEEP=7
  dropdb --force --if-exists --maintenance-db=postgres "$SCRATCH_DB"
  createdb --maintenance-db=postgres "$SCRATCH_DB"
  sql "CREATE TABLE notes (id int PRIMARY KEY, body text);
       INSERT INTO notes VALUES (1, 'keep'), (2, 'delete me');"
  BACKUP_DIR=$(mktemp -d)
  export BACKUP_DIR
}

# backup [VAR=value ...]: runs backup_db.sh once. Sets RUN_STATUS, RUN_OUT (stdout) and RUN_ERR (stderr).
backup() {
  local err
  err=$(mktemp)
  RUN_OUT=$(env "$@" bash /scripts/backup_db.sh 2>"$err")
  RUN_STATUS=$?
  RUN_ERR=$(cat "$err")
  printf '%s\n%s\n' "$RUN_OUT" "$RUN_ERR" >>"$LOG"
  rm -f "$err"
}

# restore ARGS...: runs restore_db.sh. Sets RUN_STATUS, RUN_OUT and RUN_ERR like backup.
restore() {
  local err
  err=$(mktemp)
  RUN_OUT=$(bash /scripts/restore_db.sh "$@" 2>"$err")
  RUN_STATUS=$?
  RUN_ERR=$(cat "$err")
  printf '%s
%s
' "$RUN_OUT" "$RUN_ERR" >>"$LOG"
  rm -f "$err"
}

notes() { sql "SELECT id || '|' || body FROM notes ORDER BY id" 2>/dev/null; }

dumps() { find "$BACKUP_DIR" -maxdepth 1 -name 'devcoach_*.dump' | sort; }
count_dumps() { dumps | grep -c . || true; }
make_dummies() {
  for i in 1 2 3 4 5; do : >"$BACKUP_DIR/devcoach_2020010${i}_000000.dump"; done
}

# --- backup_db.sh ---------------------------------------------------------------

check_backup_writes_one_readable_dump() {
  local name=backup_writes_one_readable_dump file
  setup_scratch
  backup
  [ "$RUN_STATUS" -eq 0 ] || { fail $name "exit $RUN_STATUS: $RUN_ERR"; return; }
  [ "$(count_dumps)" -eq 1 ] || { fail $name "expected 1 dump, found $(count_dumps)"; return; }
  file=$(dumps)
  [[ $(basename "$file") =~ ^devcoach_[0-9]{8}_[0-9]{6}\.dump$ ]] || { fail $name "bad name $file"; return; }
  pg_restore --list "$file" >/dev/null 2>&1 || { fail $name "pg_restore cannot read $file"; return; }
  [ "$(tail -n1 <<<"$RUN_OUT")" = "$file" ] || { fail $name "last stdout line is not the dump path"; return; }
  pass $name
}

check_backup_creates_missing_dir() {
  local name=backup_creates_missing_dir dir
  setup_scratch
  dir="$BACKUP_DIR/new/sub"
  backup BACKUP_DIR="$dir"
  [ "$RUN_STATUS" -eq 0 ] && [ -d "$dir" ] || { fail $name "exit $RUN_STATUS, dir exists: $([ -d "$dir" ] && echo yes || echo no)"; return; }
  pass $name
}

check_rotation_keeps_newest() {
  local name=rotation_keeps_newest left
  setup_scratch
  make_dummies
  : >"$BACKUP_DIR/notes.txt"
  backup BACKUP_KEEP=3
  [ "$RUN_STATUS" -eq 0 ] || { fail $name "exit $RUN_STATUS: $RUN_ERR"; return; }
  left=$(dumps | xargs -n1 basename | tr '\n' ' ')
  [ "$(count_dumps)" -eq 3 ] || { fail $name "kept: $left"; return; }
  [ -e "$BACKUP_DIR/devcoach_20200105_000000.dump" ] && [ -e "$BACKUP_DIR/devcoach_20200104_000000.dump" ] \
    && [ -e "$(tail -n1 <<<"$RUN_OUT")" ] || { fail $name "wrong files kept: $left"; return; }
  [ -e "$BACKUP_DIR/notes.txt" ] || { fail $name "deleted notes.txt"; return; }
  pass $name
}

check_invalid_keep_refused() {
  local name=invalid_keep_refused keep
  setup_scratch
  make_dummies
  for keep in 0 -1 abc; do
    backup BACKUP_KEEP="$keep"
    [ "$RUN_STATUS" -ne 0 ] || { fail $name "BACKUP_KEEP=$keep was accepted"; return; }
    [ "$(count_dumps)" -eq 5 ] || { fail $name "BACKUP_KEEP=$keep changed the files"; return; }
  done
  pass $name
}

check_failed_dump_leaves_nothing() {
  local name=failed_dump_leaves_nothing
  setup_scratch
  backup PGHOST=nowhere.invalid
  [ "$RUN_STATUS" -ne 0 ] || { fail $name "exit 0 with an unreachable host"; return; }
  [ -z "$(find "$BACKUP_DIR" -maxdepth 1 -name 'devcoach_*')" ] || { fail $name "left files behind"; return; }
  grep -q failed <<<"$RUN_ERR$RUN_OUT" || { fail $name "no 'failed' line logged"; return; }
  pass $name
}

check_stale_partial_removed() {
  local name=stale_partial_removed partial
  setup_scratch
  partial="$BACKUP_DIR/devcoach_20200101_000000.dump.partial"
  : >"$partial"
  backup
  [ "$RUN_STATUS" -eq 0 ] && [ ! -e "$partial" ] || { fail $name "exit $RUN_STATUS, partial still there: $([ -e "$partial" ] && echo yes || echo no)"; return; }
  pass $name
}

check_concurrent_runs_both_succeed() {
  local name=concurrent_runs_both_succeed p1 p2 s1 s2 f
  setup_scratch
  bash /scripts/backup_db.sh >>"$LOG" 2>&1 &
  p1=$!
  bash /scripts/backup_db.sh >>"$LOG" 2>&1 &
  p2=$!
  wait $p1; s1=$?
  wait $p2; s2=$?
  [ "$s1" -eq 0 ] && [ "$s2" -eq 0 ] || { fail $name "exit codes $s1 and $s2"; return; }
  [ "$(count_dumps)" -eq 2 ] || { fail $name "expected 2 dumps, found $(count_dumps)"; return; }
  for f in $(dumps); do
    pg_restore --list "$f" >/dev/null 2>&1 || { fail $name "unreadable $f"; return; }
  done
  pass $name
}

# --- restore_db.sh --------------------------------------------------------------

check_restore_brings_data_back() {
  local name=restore_brings_data_back dump sleeper
  setup_scratch
  backup
  dump=$(tail -n1 <<<"$RUN_OUT")
  sql "DELETE FROM notes WHERE id = 2; INSERT INTO notes VALUES (3, 'added later');"
  # Another session holds the database open, as the backend would.
  psql -qtAX -c 'SELECT pg_sleep(30)' >/dev/null 2>&1 &
  sleeper=$!
  sleep 1
  restore "$dump" --yes
  kill "$sleeper" 2>/dev/null
  wait "$sleeper" 2>/dev/null
  [ "$RUN_STATUS" -eq 0 ] || { fail $name "exit $RUN_STATUS: $RUN_ERR"; return; }
  [ "$(notes)" = $'1|keep
2|delete me' ] || { fail $name "rows after restore: $(notes | tr '
' ' ')"; return; }
  pass $name
}

check_restore_requires_yes() {
  local name=restore_requires_yes dump
  setup_scratch
  backup
  dump=$(tail -n1 <<<"$RUN_OUT")
  sql "INSERT INTO notes VALUES (3, 'still here');"
  restore "$dump"
  [ "$RUN_STATUS" -ne 0 ] || { fail $name "ran without --yes"; return; }
  [ "$(notes | wc -l)" -eq 3 ] || { fail $name "the database changed"; return; }
  pass $name
}

check_restore_rejects_unreadable_file() {
  local name=restore_rejects_unreadable_file bad
  setup_scratch
  bad="$BACKUP_DIR/devcoach_20200101_000000.dump"
  echo "not a dump" >"$bad"
  restore "$bad" --yes
  [ "$RUN_STATUS" -ne 0 ] || { fail $name "accepted a file that is not a dump"; return; }
  restore "$BACKUP_DIR/missing.dump" --yes
  [ "$RUN_STATUS" -ne 0 ] || { fail $name "accepted a missing file"; return; }
  [ "$(notes | wc -l)" -eq 2 ] || { fail $name "the database changed: $(notes | tr '
' ' ')"; return; }
  pass $name
}

# --- backup_loop.sh -------------------------------------------------------------

# loop_call FUNCTION [VAR=value ...]: sources the loop without starting it and calls one function.
loop_call() {
  local fn=$1
  shift
  env "$@" BACKUP_LOOP_SOURCED=1 bash -c 'source /scripts/backup_loop.sh && '"$fn"
}

check_loop_backs_up_when_none() {
  local name=loop_backs_up_when_none
  setup_scratch
  loop_call run_check >>"$LOG" 2>&1 || { fail $name "run_check failed"; return; }
  [ "$(count_dumps)" -eq 1 ] || { fail $name "expected 1 dump, found $(count_dumps)"; return; }
  pass $name
}

check_loop_skips_fresh_backup() {
  local name=loop_skips_fresh_backup
  setup_scratch
  backup
  loop_call run_check >>"$LOG" 2>&1 || { fail $name "run_check failed"; return; }
  [ "$(count_dumps)" -eq 1 ] || { fail $name "backed up again: $(count_dumps) dumps"; return; }
  pass $name
}

check_loop_backs_up_when_old() {
  local name=loop_backs_up_when_old
  setup_scratch
  backup
  touch -d '25 hours ago' "$(tail -n1 <<<"$RUN_OUT")"
  loop_call run_check >>"$LOG" 2>&1 || { fail $name "run_check failed"; return; }
  [ "$(count_dumps)" -eq 2 ] || { fail $name "expected 2 dumps, found $(count_dumps)"; return; }
  pass $name
}

check_loop_ignores_partial_only() {
  local name=loop_ignores_partial_only
  setup_scratch
  : >"$BACKUP_DIR/devcoach_20991231_000000.dump.partial"
  if loop_call backup_is_due >>"$LOG" 2>&1; then pass $name; else fail $name "a .partial file counted as a backup"; fi
}

check_loop_survives_failed_backup() {
  local name=loop_survives_failed_backup out
  setup_scratch
  out=$(loop_call run_check PGHOST=nowhere.invalid 2>&1)
  local status=$?
  printf '%s
' "$out" >>"$LOG"
  [ "$status" -eq 0 ] || { fail $name "run_check exited $status"; return; }
  grep -q failed <<<"$out" || { fail $name "no 'failed' line logged"; return; }
  pass $name
}

check_loop_stops_on_term() {
  local name=loop_stops_on_term pid start status
  setup_scratch
  backup
  bash /scripts/backup_loop.sh >>"$LOG" 2>&1 &
  pid=$!
  sleep 2
  start=$(date +%s)
  kill -TERM "$pid"
  wait "$pid"
  status=$?
  [ "$status" -eq 0 ] || { fail $name "exited $status"; return; }
  [ $(($(date +%s) - start)) -le 3 ] || { fail $name "took more than 3 seconds to stop"; return; }
  pass $name
}

check_loop_invalid_interval_falls_back() {
  local name=loop_invalid_interval_falls_back value out
  setup_scratch
  backup
  for value in 24h abc 0; do
    out=$(loop_call run_check BACKUP_INTERVAL_HOURS="$value" 2>&1)
    printf '%s
' "$out" >>"$LOG"
    [ "$(count_dumps)" -eq 1 ] || { fail $name "BACKUP_INTERVAL_HOURS=$value backed up again despite a fresh backup"; return; }
    grep -q 'BACKUP_INTERVAL_HOURS' <<<"$out" || { fail $name "BACKUP_INTERVAL_HOURS=$value was not reported"; return; }
  done
  pass $name
}

check_loop_retries_soon_after_failure() {
  local name=loop_retries_soon_after_failure out
  setup_scratch
  out=$(loop_call 'run_check; echo "NEXT=$NEXT_CHECK_SECONDS"' PGHOST=nowhere.invalid 2>&1)
  printf '%s
' "$out" >>"$LOG"
  grep -q '^NEXT=300$' <<<"$out" || { fail $name "after a failure the next check is not in 5 minutes: $(grep NEXT= <<<"$out")"; return; }
  out=$(loop_call 'run_check; echo "NEXT=$NEXT_CHECK_SECONDS"' 2>&1)
  printf '%s
' "$out" >>"$LOG"
  grep -q '^NEXT=3600$' <<<"$out" || { fail $name "after a success the next check is not in an hour: $(grep NEXT= <<<"$out")"; return; }
  pass $name
}

# Runs last: it reads everything the other checks printed.
check_password_never_logged() {
  local name=password_never_logged
  [ -n "${PGPASSWORD:-}" ] || { fail $name "PGPASSWORD is empty, cannot check"; return; }
  if grep -qF -- "$PGPASSWORD" "$LOG"; then fail $name "the password appears in script output"; else pass $name; fi
}

CHECKS=(
  check_backup_writes_one_readable_dump
  check_backup_creates_missing_dir
  check_rotation_keeps_newest
  check_invalid_keep_refused
  check_failed_dump_leaves_nothing
  check_stale_partial_removed
  check_concurrent_runs_both_succeed
  check_restore_brings_data_back
  check_restore_requires_yes
  check_restore_rejects_unreadable_file
  check_loop_backs_up_when_none
  check_loop_skips_fresh_backup
  check_loop_backs_up_when_old
  check_loop_ignores_partial_only
  check_loop_survives_failed_backup
  check_loop_stops_on_term
  check_loop_invalid_interval_falls_back
  check_loop_retries_soon_after_failure
)

for check in "${CHECKS[@]}"; do "$check"; done
check_password_never_logged

dropdb --force --if-exists --maintenance-db=postgres "$SCRATCH_DB"
rm -f "$LOG"
echo "$FAILURES check(s) failed"
exit "$FAILURES"
