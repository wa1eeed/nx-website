# Database backup and restore (owner 6.85)

The Hub backs up its own PostgreSQL database once a day from inside its
container and stores the dump in a **private** Cloudflare R2 bucket. This page
is the setup, restore and test-restore procedure. Nothing here is automatic in
production until the owner creates the private bucket and deploys the Hub.

## How it works

- Schedule: daily at 03:30 Asia/Riyadh, checked every minute by the Hub
  process, with catch-up if the Hub was down at 03:30. One scheduled attempt
  per Riyadh day; a failed day is not retried automatically.
- Mechanism: `pg_dump -Fc --no-owner --no-acl` (custom format, compressed)
  using the PostgreSQL 16 client installed in `backend/Dockerfile`
  (`postgresql16-client`, matching the PostgreSQL 16 server). The connection
  is passed through `PG*` environment variables, never on the command line.
- Storage: uploaded over the R2 S3 API to a separate private bucket under the
  `db-backups/` prefix (both configurable in the admin card), object name
  `nx-hub-<UTC timestamp>-<random>.dump`. There is no public URL for a backup,
  and the bucket must be named explicitly so a dump can never land in the
  public media bucket by accident.
- Verification: after upload the object size on R2 must equal the dump size;
  the SHA-256 of the dump is recorded. Success is recorded only after that.
- Retention: the last 14 successful backups by default (admin card, 1 to 90);
  older objects are deleted from R2 and their rows marked `pruned`.
- Records: every attempt is a row in `db_backups` (migration
  `039_db_backups`), shown in `/admin` → حالة المنصة → بطاقة «النسخ الاحتياطي»
  (admins with `settings.manage` only): last backup time, size and status,
  «نسخ الآن» manual run (audited as `backup.run`), enable switch, retention,
  bucket and prefix.
- Guarded failure: if `pg_dump` is missing, the bucket is not set, or R2
  credentials are missing or rejected, the attempt is recorded as `failed`
  with the reason, a `[backup]` line is logged, and a `backup.problem` notice
  is sent through the existing notification rules (in-app and email to
  super admins, at most once per distinct failure per Riyadh day). The
  «حالة المنصة» page also shows a «النسخ الاحتياطي» check. A backup is never
  reported as successful unless the upload was verified.

## One-time setup (owner)

1. In Cloudflare → R2, create a **private** bucket for backups, for example
   `nx-backups`. Do not enable its public `r2.dev` URL or a custom domain.
2. In R2 → Manage API tokens, create a token with **Object Read & Write**
   scoped to that bucket only (recommended), or extend the existing media
   token to also cover it. A token scoped only to the media bucket cannot
   write backups.
3. Deploy the Hub (Coolify redeploy of the Hub app) so the new image with
   `postgresql16-client` and migration `039_db_backups` runs.
4. Give the Hub the backup credentials, either way:
   - Preferred: set `BACKUP_R2_ACCOUNT_ID`, `BACKUP_R2_ACCESS_KEY_ID` and
     `BACKUP_R2_SECRET_ACCESS_KEY` in the Hub app environment in Coolify, then
     redeploy or restart the Hub. `BACKUP_R2_BUCKET` can also name the bucket.
   - Or reuse the media storage credentials (الإعدادات → التخزين والوسائط, or
     `R2_*` variables) if that token covers the backup bucket.
5. In `/admin` → حالة المنصة → «النسخ الاحتياطي»: write the bucket name, keep
   retention at 14, keep the daily switch on, save, then press «نسخ الآن» and
   confirm the card shows a successful backup with a size. Also confirm the
   object exists in the R2 bucket in Cloudflare.

## Environment variables

| Variable | Meaning |
|---|---|
| `BACKUP_R2_BUCKET` | Private backup bucket name (the admin card setting wins when set) |
| `BACKUP_R2_PREFIX` | Object prefix inside the bucket, default `db-backups` |
| `BACKUP_R2_ACCOUNT_ID`, `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY` | Backup-only R2 credentials; each falls back to the media storage credential when unset |
| `BACKUP_R2_ENDPOINT` | Overrides the S3 endpoint (tests use a local fake) |
| `PG_DUMP_PATH` | Overrides the `pg_dump` binary path, default `pg_dump` on PATH |

## Restore procedure

Restore into a **new, empty** database first and check it before pointing the
Hub at it. Never restore over the live database without a fresh manual backup
and the owner's explicit approval.

1. Download the chosen dump from the private R2 bucket (Cloudflare dashboard,
   or any S3 client with the backup token), for example
   `db-backups/nx-hub-20261218-003001-a1b2c3d4e5f6.dump`. Note its recorded
   SHA-256 in the admin card history or `db_backups` and verify the file:
   `sha256sum <file>` must match.
2. On the VPS (or any machine with PostgreSQL 16 client tools and network
   access to the database), create the target database. In Coolify, either
   create a new PostgreSQL resource or use the existing one with a new
   database name. From a shell with `psql`:
   `psql "<admin connection string>" -c 'CREATE DATABASE nx_hub_restore;'`
3. Restore the custom-format dump:
   `pg_restore --no-owner --no-acl --dbname="<connection string for nx_hub_restore>" <file>`
   Add `--clean --if-exists` only when restoring into a database that already
   has objects and you intend to replace them.
4. Check the restored database: `psql "<connection string>" -c 'SELECT count(*) FROM users;'`
   and spot-check recent rows (`leads`, `landing_pages`, `db_backups`), then
   confirm the latest migration:
   `psql "<connection string>" -c 'SELECT max(version) FROM schema_migrations;'`
5. Point the Hub at the restored database: in Coolify, set the Hub app
   `DATABASE_URL` to the restored database connection string and redeploy.
   The boot migration run is idempotent and applies anything newer.
6. Open `/admin`, sign in, and check حالة المنصة and recent data before
   announcing recovery. Keep the old database untouched until the owner
   decides to delete it.

## Test-restore procedure (do this monthly)

1. Press «نسخ الآن» in the admin card and wait for success.
2. Download that dump and verify its SHA-256 as above.
3. Restore it into a throwaway database (`nx_hub_restore_test`) with the
   `pg_restore` command above.
4. Run the checks in step 4 of the restore procedure and record the date and
   result. Drop the throwaway database afterwards.
5. If any step fails, fix the cause the same day; an untested backup is not a
   backup.

## Recommended complement: Coolify scheduled database backup

Coolify can back up its PostgreSQL resource on a schedule to S3-compatible
storage (the same private R2 bucket works). Enable it as a second, independent
line of defence, because it does not depend on the Hub container running:

1. In Coolify, open the PostgreSQL resource used by the Hub → Backups.
2. Add an S3 storage destination pointing at the private R2 bucket (endpoint
   `https://<account-id>.r2.cloudflarestorage.com`, region `auto`, the backup
   token keys), or create a separate bucket for Coolify backups.
3. Enable scheduled backups, daily, with a retention of at least 14, and run
   one manual backup to confirm it lands in R2.
4. Coolify backups restore through the same resource's Backups tab (Restore),
   or by downloading the file and using `pg_restore` as above.

Either system alone is better than none; together they cover a dead Hub
container (Coolify) and a misconfigured database resource schedule (Hub).
