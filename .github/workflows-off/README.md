# Workflows that are switched off

GitHub runs only the files in `.github/workflows/`. The files here do not run.

They were moved here in the first commit of this repository, which is a copy of another
repository's history, because they still name that repository's Worker, sign-in project or
database connections:

- `hyperdrive-staging.yml`: creates or updates a database connection. Not needed for now: the owner
  creates this platform's connection in the Cloudflare dashboard.
- `load-*.yml` (eleven): load data into the database; three of them also run on a schedule. The
  other repository still runs them, into the same database, until the owner switches over; then
  each is moved to `.github/workflows/`, and switched off in the other repository the same day, so
  two copies never load at once. Since F-329 they name one secret only, this platform's own
  database (`PETROLEUM_STAGING_DB_URL`), and no longer sign in to the other platform's database to
  measure its size (`scripts/review-workflows.test.js` holds that).

`.github/dependabot.off.yml` is Dependabot's configuration, paused the same way.

- `deploy.yml` is no longer here: the owner switched it on on 2026-11-26 by moving it to
  `.github/workflows/`. Every merge to `main` now starts it, with no person in between; a run that succeeds applies
  migrations to petroleum-staging, deploys the Worker named `petroleum` and passes a smoke test.
