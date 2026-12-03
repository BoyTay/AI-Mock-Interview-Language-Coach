# Database backup design (issue #36)

**Intent:** the app keeps a single user's practice history in Postgres: profile and CV, interview sessions and reports, Writing and Speaking submissions, flashcards, and streak days. Today nothing copies that data anywhere. A `docker compose down -v`, a broken volume or a bad migration loses all of it. KeHoach (Week 6) asks for a `backup_db.sh` that exports this personal data on a schedule. Issue #36 adds that script, runs it automatically, documents and tests the restore, and keeps the DB password out of command lines and logs.

## Goals

1. `scripts/backup_db.sh` writes a compressed `pg_dump` whose file name carries the date and time, and keeps only the newest N files.
2. It runs on its own schedule in a separate Compose service, with no action from the user.
3. A documented restore with `pg_restore`, tried for real: delete test data, restore from the backup, and the data is back exactly as it was.
4. The DB password never appears on a command line, in `ps` output, or in a log.

## Non-goals

- Backing up the audio recordings in the `audio_uploads` volume (decided with the user, option A). They are temporary already (`AUDIO_RETENTION_DAYS`, 90 by default), and scores, feedback and transcripts are in the database. After a restore without the volume, only playback is lost, and the app already handles a missing recording.
- Off-machine copies (cloud storage, another disk). The backups land in a folder on the host, and the user can copy that folder anywhere.
- Point-in-time recovery or WAL archiving.
- Encrypting the dump files.

## Anti-goals

- **Backups that die with the data.** Backups must not live in a Docker volume, where `docker compose down -v` would delete them together with `pgdata`.
- **A missed schedule that nobody notices.** A laptop that is off at the scheduled time must still get its backup the next time Docker runs.
- **A broken or half-written dump counted as the latest backup**, which would push a good one out of the N kept.
- **A password in `ps`, `docker compose logs` or shell history.**
- **A restore that quietly mixes old and new rows.** After a restore, the database must equal the backup.

## Approaches (decided with the user)

**What to back up: A, chosen.** The database only. Rejected: B, the database plus the `audio_uploads` volume. It gives a fuller restore, but the files are much larger and the script and the restore steps double in complexity.

**How it is scheduled: 1, chosen.** A separate `backup` service in `docker-compose.yml`. It reuses the `pgvector/pgvector:pg16` image, so `pg_dump` matches the server's version. A small shell loop checks every hour and runs `backup_db.sh` when the newest backup is older than 24 hours. A laptop that was off overnight gets its backup soon after Docker starts again. This follows the existing `cleanup` service (`--every 24h`) and needs no new Dockerfile. Rejected:
- 2, real cron in its own image: it needs a Dockerfile, misses runs when the machine is off at the set time, and cron does not pass the container's environment through, which is exactly where passwords tend to leak.
- 3, Windows Task Scheduler calling `docker compose exec`: it is tied to one machine, does not travel with the repo, and the issue asks for a container or a service.

## Design

### Files

- `scripts/backup_db.sh`: one backup and its rotation. It can be run by hand.
- `scripts/backup_loop.sh`: the schedule. It is the `backup` service's command.
- `scripts/restore_db.sh`: restores one backup file into the database.
- `scripts/test_backup.sh`: an automated check of all three, run inside the `backup` container against a scratch database.
- `docker-compose.yml`: the new `backup` service.
- `.env.example`: `BACKUP_KEEP=7` and `BACKUP_INTERVAL_HOURS=24`, with comments.
- `.gitignore`: `backups/`.
- `.gitattributes` (new): `*.sh text eol=lf`. This repo has `core.autocrlf=true` on Windows. Without the rule, the scripts check out with CRLF line endings, and bash in the Linux container fails on them.
- `README.md`: a "Sao lưu và khôi phục" section.

### The `backup` service

- Image `pgvector/pgvector:pg16`.
- `entrypoint: ["bash", "/scripts/backup_loop.sh"]`. The entrypoint must be overridden; the image's own entrypoint would start a second Postgres server.
- `depends_on: db` with `condition: service_healthy`, and `restart: unless-stopped`.
- Volumes: `./scripts:/scripts:ro` and `./backups:/backups`. The backups go to a host folder, so they survive `down -v`.
- Environment:
  - `PGHOST=db`, `PGUSER`, `PGDATABASE` and `PGPASSWORD`, all from the same `.env` values the `db` service uses.
  - `BACKUP_DIR=/backups`.
  - `BACKUP_KEEP`, default 7.
  - `BACKUP_INTERVAL_HOURS`, default 24.
- The libpq variables mean that `pg_dump`, `pg_restore` and `psql` take no password or connection URL argument. The password exists only in the container's environment, never in argv. *Claude's call:* environment variables rather than a mounted `.pgpass` file. They are the same mechanism the `backend` service already uses for `DATABASE_URL`, and a `.pgpass` would need its own secret file and file-mode handling on a Windows host.

### `backup_db.sh`

- `set -euo pipefail`. It reads `BACKUP_DIR` (default `/backups`) and `BACKUP_KEEP` (default 7). It refuses to run, with a clear message, if `BACKUP_KEEP` is not a whole number of at least 1.
- **Write:** `pg_dump --format=custom` (compressed, the format `pg_restore` reads) to `devcoach_YYYYMMDD_HHMMSS.dump.partial` in `BACKUP_DIR`. The time is the container's clock, which is UTC, and the README says so.
- **Check:** `pg_restore --list` on the partial file must succeed. Only then is the file renamed to `devcoach_YYYYMMDD_HHMMSS.dump`.
- **On any failure:** the partial file is deleted, an error line is logged, and the script exits non-zero. Older backups are left untouched.
- **Rotate:** after a successful backup, keep the newest `BACKUP_KEEP` files matching `devcoach_*.dump`, sorted by name (the time stamp sorts correctly as text), and delete the rest. Only files that match the pattern are touched. Leftover `.partial` files from a crash are removed at the start of a run.
- **Log:** one line per event, starting with an ISO time: started, written (file name and size), rotated (what was deleted), or failed. It never prints the environment, a connection string, or the password.

### `backup_loop.sh`

- On start, and then every `BACKUP_CHECK_SECONDS` (3600; an internal constant, not in `.env`), it looks at the newest `devcoach_*.dump`. If there is none, or it is older than `BACKUP_INTERVAL_HOURS`, it runs `backup_db.sh`.
- A failed backup is logged and retried at the next check (an hour later). The loop does not exit, so the service stays up.
- Age is taken from the file's modification time. *Claude's call:* the modification time rather than the name, so a file copied in by hand also counts.
- It exits cleanly on SIGTERM, so `docker compose stop` doesn't wait 10 seconds.

### Restore

`restore_db.sh <file>` restores the named backup into `PGDATABASE`.

- **Fresh database:** it runs `dropdb --force` on the database, `createdb`, then `pg_restore --no-owner --exit-on-error` into the new, empty database. The result matches the backup exactly: no rows left over from after the backup, and the `alembic_version` table comes back with it. *Claude's call:* recreating the database rather than `pg_restore --clean`. `--clean` on a non-empty database can leave objects created after the backup in place, and it has to drop and recreate the `vector` extension while tables still depend on it.
- **Safety:**
  - It refuses to run without `--yes`.
  - It refuses a file that `pg_restore --list` cannot read, before it drops anything.
  - It prints the file name and the target database before it starts.
- **README steps:**
  1. `docker compose stop backend cleanup`.
  2. `docker compose exec backup bash /scripts/restore_db.sh /backups/<file> --yes`.
  3. `docker compose start backend cleanup`.
  - The README also says that a backup taken by hand just before a restore lets the user undo it.

### Testing

**`test_backup.sh`** runs with `docker compose exec backup bash /scripts/test_backup.sh`. It works on a scratch database, `devcoach_backup_test`, and a scratch folder, so it never touches the real database or `./backups`. It checks:
1. A backup of a database with a known row produces exactly one `devcoach_*.dump` file, which `pg_restore --list` reads.
2. Rotation: with `BACKUP_KEEP=3` and 5 older dummy files, the 3 newest remain, and a non-matching file in the folder is left alone.
3. The acceptance criterion: delete the known row and insert another, then restore. The deleted row is back, the inserted row is gone, and the table matches the backup row for row.
4. A failed dump (an unreachable `PGHOST`) leaves no `.dump` or `.partial` file and exits non-zero.
5. The captured output of the backup and restore runs never contains the password.
6. `restore_db.sh` without `--yes`, or with an unreadable file, exits non-zero and leaves the database as it was.
7. `backup_loop.sh`'s age check: with a fresh backup it skips, and with an old one (modification time moved back with `touch -d`) it backs up. The loop body is a function the test can call once.

It prints PASS or FAIL for each check and exits non-zero on any failure.

**Real-database drill:** after the automated test passes, the full criterion is run once on the real database, with the user's agreement at that moment, since it replaces their live data:
1. Back up.
2. Record row counts per table.
3. Delete a test row.
4. Restore.
5. Compare the row counts and the deleted row.

The result goes in the PR.

## Left to the builder

- The internal names of the shell functions.
- The exact log wording, within the rules above.
- How `test_backup.sh` builds the scratch database: a small table of its own is enough, so it does not depend on the app's migrations.
