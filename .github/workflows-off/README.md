# Workflows that are switched off

GitHub runs only the files in `.github/workflows/`. The files here do not run.

They were moved here in the first commit of this repository, which is a copy of another
repository's history, because they still name that repository's Worker, sign-in project or
database connections:

- `hyperdrive-staging.yml`: creates or updates a database connection. Not needed for now: the owner
  creates this platform's connection in the Cloudflare dashboard.

No `load-*.yml` is here any more; all eleven are in `.github/workflows/`. Seven were moved to `.github/workflows/` on the
switch-over day, 2026-11-27 (F-329-3), after the owner had switched them off in the other
repository, so two copies never load at once. The eighth, `load-petrinex.yml`, was held off with
prices, frac and land sales until its fault (stored months deleted at the year's turn) was fixed by F-331;
F-331-2 moved it, with a monthly schedule. The ninth, `load-prices.yml`, was held off with frac
and land sales until its fault (a failed download replaced the whole price table with what it did
get) was fixed by F-332 to F-332-5; F-332-2 moved it, started by hand only until its first run is
reconciled (F-332-6 added its schedule). The tenth, `load-frac.yml`, was moved by F-333-2,
started by hand only until its first run was checked (F-333-3 added its schedule). The eleventh,
`load-land-sales.yml`, was held off until its fault (a results file the site no longer had loaded
as a sale with no results) was fixed by F-334; F-334-2 moved it, started by hand only. The licence
lists run every day, Petrinex and frac every month and prices twice a month; the rest are started
by hand from the Actions tab. All eleven name one secret only, this
platform's own database (`PETROLEUM_STAGING_DB_URL`; `scripts/review-workflows.test.js` holds
that).

`.github/dependabot.off.yml` is Dependabot's configuration, paused the same way.

- `deploy.yml` is no longer here: the owner switched it on on 2026-11-26 by moving it to
  `.github/workflows/`. Every merge to `main` now starts it, with no person in between; a run that succeeds applies
  migrations to petroleum-staging, deploys the Worker named `petroleum` and passes a smoke test.
