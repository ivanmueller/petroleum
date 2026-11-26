# Workflows that are switched off

GitHub runs only the files in `.github/workflows/`. The files here do not run.

They were moved here in the first commit of this repository, which is a copy of another
repository's history. As copied, they still name that repository's Worker, sign-in project and
database connections, so none of them may run until each has been pointed at this platform and
reviewed:

- `deploy-staging.yml`: deploys the Worker and applies database migrations.
- `hyperdrive-staging.yml`: creates or updates a database connection.
- `load-*.yml` (eleven): load data into the database; three of them also run on a schedule.

`.github/dependabot.off.yml` is Dependabot's configuration, paused the same way.

A workflow is switched back on by moving its file to `.github/workflows/` in a pull request of
its own, a governance change that needs a Codex review and the owner's approval. The plan is
`docs/PETROLEUM_SPLIT_PLAN.md`, section 4.2.
