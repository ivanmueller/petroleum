# The local backup of petroleum-staging (F-398)

The hosted database is on Supabase's free plan, which keeps no backups. You take one on your own computer each week and again before you label a pull request that changes the database (the owner, 2026-12-03). It holds the data that cannot be fetched again, such as the AER daily lists as they were captured. Sign-in is left out (the owner, 2026-12-03): if the project were ever lost, you would make your login again.

**The backup holds real records.** It stays in `C:\petroleum-backups`, which only your Windows account can open. The script sets that up and checks it. Never put a backup in the repository, a chat, an upload or a shared folder. The last 8 backups are kept, and older ones are deleted by the script.

## What you need once

1. Docker Desktop, running (its whale icon in the taskbar).
2. The repository at `C:\Dev\petroleum`, with `pnpm install` done.
3. The database login: in Supabase, open the project **petroleum-staging**, click **Connect** at the top, choose **Session pooler**, and copy the URI. Put the database password in place of `[YOUR-PASSWORD]`. Keep it in your password manager, never in a file in the repository or in chat. If you do not have the password, ask in the thread first: resetting it also breaks the deploy until the GitHub secret is changed too.

## Each week, and before a database change

1. Start Docker Desktop and wait until it says it is running.
2. Open PowerShell in `C:\Dev\petroleum`, then run `git pull` to bring the repository up to date.
3. Run `pnpm backup:db`. Paste the login when it asks (nothing shows while you paste), then press Enter. It ends with "Backup … saved". Loads wait while it runs, for a few minutes at most.
4. Run `pnpm backup:restore-check`. It builds a throwaway copy of the database in Docker, loads the backup into it, compares every table's row count with the counts taken at backup time, and then deletes the copy. It ends with "Restore check passed". The result is also added to `C:\petroleum-backups\restore-checks.log`.
5. Tell the thread or the coordinator the two last lines, the "saved" one and the "passed" one. They hold counts, no records.

If either step fails, it says what failed and keeps nothing from that run. A backup never holds the locks for more than 9 minutes. The earlier backups stay as they were. Send the message in the thread. It holds no records.

Now and then, copy the newest backup (the `.dump` file and its `.json`) to an external drive kept somewhere safe.

## How it works (for review)

- `scripts/backup-db.js` only accepts petroleum-staging's own login, and it verifies the server against Supabase's root certificate. First it takes the loaders' turn and the migration lock, so no load and no migration runs while it reads. Then it counts every table of the `petro` and `app` schemas inside one snapshot and dumps that same snapshot with `pg_dump` in Docker. It checks that the archive holds every counted table and sequence, and writes the manifest of counts. Only then does it delete old backups.
- `scripts/backup-restore-check.js` starts its own local Supabase database, under the project `petroleum-restore-check` and its own port, so it never touches the normal local one. Before any row moves, it closes that database to every connection but its superuser's, over the container's own socket. It checks the archive's hash and the migrations first. It restores the data inside that database's own container, compares counts, recomputes the hash of every stored AER file, and then deletes the instance. It gives the result only once the instance and its data volume are confirmed gone.
- Errors show no values: a failed restore names the table only, and the database is told to keep failing statements and their details out of its log.
- The decisions are tested in `scripts/backup-lib.test.js` with made-up values. The whole run was proven on a local database of made-up rows. Its first proof on the real data is your first run, recorded in `docs/items/F-398.md`.
- A restore onto a new project would also need your login made again and linked to the restored organization. That step is F-414, to do before any real recovery.
