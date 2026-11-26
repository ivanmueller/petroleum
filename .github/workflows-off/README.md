# Workflows that are switched off

GitHub runs only the files in `.github/workflows/`. The files here do not run.

They were moved here in the first commit of this repository, which is a copy of another
repository's history, because they still name that repository's Worker, sign-in project or
database connections:

- `hyperdrive-staging.yml`: creates or updates a database connection. Not needed for now: the owner
  creates this platform's connection in the Cloudflare dashboard.
- `load-*.yml` (eleven): load data into the database; three of them also run on a schedule. The
  other repository still runs them, into the same database, until the owner switches over; then
  each is pointed at this repository's secrets and moved to `.github/workflows/`, and switched off
  in the other repository the same day, so two copies never load at once.

`.github/dependabot.off.yml` is Dependabot's configuration, paused the same way.

- `deploy.yml`: the deploy, rewritten for this platform (migrations to petroleum-staging only,
  then the Worker named `petroleum`, then a smoke test). It waits here for the owner to switch it
  on, by moving it to `.github/workflows/`: from then on every merge to `main` deploys with no
  person in between.
