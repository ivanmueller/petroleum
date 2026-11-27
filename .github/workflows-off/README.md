# Workflows that are switched off

GitHub runs only the files in `.github/workflows/`. The files here do not run.

They were moved here in the first commit of this repository, which is a copy of another
repository's history, because they still name that repository's Worker, sign-in project or
database connections:

- `hyperdrive-staging.yml`: creates or updates a database connection. Not needed for now: the owner
  creates this platform's connection in the Cloudflare dashboard.
- `load-petrinex.yml`: the Petrinex production loader. It stays off since the switch-over
  (F-329-3): each run replaces all production with the last four to five years, so a run after a
  new year begins would drop a year that cannot be downloaded again (F-331).
- `load-frac.yml`: the frac loader. It stays off too: its reader stores a missing water volume as
  zero (F-331). Its whole copy is replaced from the AER's complete file at each run, so nothing is
  lost by waiting. The other nine loader workflows were moved to `.github/workflows/` on the switch-over day, and the other repository's
  copies were switched off the same day, so two copies never load at once.

`.github/dependabot.off.yml` is Dependabot's configuration, paused the same way.

- `deploy.yml` is no longer here: the owner switched it on on 2026-11-26 by moving it to
  `.github/workflows/`. Every merge to `main` now starts it, with no person in between; a run that succeeds applies
  migrations to petroleum-staging, deploys the Worker named `petroleum` and passes a smoke test.
