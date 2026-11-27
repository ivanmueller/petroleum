# Setting up the platform (the owner, once)

The steps that only an account holder can do, in order. Never paste a password, key or token into a chat: each goes straight into the page named. Claude needs back only what is marked **send to Claude**, none of it secret. Nothing here changes the code: the repository goes up as it is, and every change after it goes through the strict review.

## 1. Supabase: its own organization

1. Supabase → the organization menu at the top left → **New organization**. Name: `Petroleum`. Plan: Free.
2. Open the project `petroleum-staging` → **Project Settings** → **General** → **Transfer project** → choose `Petroleum` → confirm. Its address, data and logins stay the same, so the old map in GSS keeps working.
3. In `petroleum-staging`: **Authentication** → **Sign In / Providers**: turn **Allow new users to sign up** off, and leave **Email** on.

## 2. GitHub: the secrets the deploy uses

In `ivanmueller/petroleum`:

1. **Settings** → **Environments** → **New environment** → name it `staging` → **Deployment branches and tags**: **Selected branches** → add `main`.
2. In that environment, **Add environment secret**, four times:
   - `CLOUDFLARE_API_TOKEN`: Cloudflare → your profile icon → **My Profile** → **API Tokens** → **Create Token** → the **Edit Cloudflare Workers** template → your account → **Create**. Copy it once and paste it here.
   - `CLOUDFLARE_ACCOUNT_ID`: Cloudflare → **Workers & Pages** → the **Account ID** on the right.
   - `PETROLEUM_STAGING_DB_URL`: Supabase → `petroleum-staging` → **Connect** → **Session pooler** → the URI, with the database password in place of `[YOUR-PASSWORD]`. It is the same value the GSS repository uses under the same name.
   - `MAPBOX_PUBLIC_TOKEN`: the Mapbox token the map uses today (Mapbox → **Tokens**).
3. **Settings** → **Secrets and variables** → **Actions** → **Variables** → **New repository variable**: `SUPABASE_PUBLISHABLE_KEY`, with the value from Supabase → `petroleum-staging` → **Project Settings** → **API Keys** → the **publishable** key (it starts `sb_publishable_`; it is public, not a secret).

## 3. GitHub: the work becomes `main`, and the deploy goes on

1. **Code** → the branch menu → **View all branches** → the pencil beside `claude/festive-heisenberg-w7z65i` → rename it to `main`. (That branch holds everything; `seed` stopped five commits earlier and can be deleted afterwards.) **Settings** → **General** → **Default branch** must say `main`.
2. **Settings** → **Actions** → **General** → **Allow all actions and reusable workflows** → **Save**.
3. Switch the deploy on: **Code** → `.github/workflows-off/deploy.yml` → the pencil (edit) → in the file name box, change `workflows-off` to `workflows` → **Commit changes** → commit directly to `main`. That commit starts it: **Actions** → **Deploy** shows it running. It applies the new migrations to `petroleum-staging` and puts the Worker `petroleum` on Cloudflare.
4. When it is green: **send to Claude** the address it ends with (`https://petroleum.<your account>.workers.dev`).

## 4. Supabase: your login and the accounts connection

1. `petroleum-staging` → **Authentication** → **Users** → **Add user** → **Create new user**: your email and a password, with **Auto Confirm User** ticked.
2. **SQL Editor** → **New query** → paste the three statements below, put a long password of your own choosing where it says `CHOOSE-A-LONG-PASSWORD` and your email where it says `YOUR-EMAIL`, then **Run**. Keep that password for the next step; it is never sent to anyone.

   ```sql
   -- The login the Worker uses for accounts.
   alter role app_api with login password 'CHOOSE-A-LONG-PASSWORD';

   -- Your organization, with the same ID as your map layers, so they show.
   insert into app.organizations (id, display_name)
   values (coalesce((select organization_id from petro.map_layers limit 1), gen_random_uuid()), 'Petroleum');

   -- You, as its admin.
   insert into app.organization_members (organization_id, user_id, role, status, joined_at)
   select o.id, u.id, 'org_admin', 'active', now()
   from app.organizations o, auth.users u
   where o.display_name = 'Petroleum' and u.email = 'YOUR-EMAIL';
   ```

3. **Authentication** → **URL Configuration** → **Site URL**: the address from step 3.4.
4. Cloudflare → **Storage & Databases** → **Hyperdrive** → **Create configuration**. Name: `petroleum-accounts`. Connect to a public database, with the values from Supabase → **Connect** → **Session pooler**: its host, port `5432`, database `postgres`, user `app_api.ubgyatbzjctsgzcsvwgc`, and the password from step 4.2. **Create**.
5. Copy the new configuration's **ID** (32 letters and numbers; not secret). In GitHub: **Settings** → **Secrets and variables** → **Actions** → **Variables** → **New repository variable**: `ACCOUNTS_HYPERDRIVE_ID`, with that ID. Then **Actions** → **Deploy** → **Run workflow** → **Run workflow**. That deploy connects sign-in; no change to the code is needed.

## 5. Cloudflare: the Worker's own keys

Cloudflare → **Workers & Pages** → `petroleum` → **Settings** → **Variables and Secrets** → **Add**, type **Secret**, three times:

- `SUPABASE_SECRET_KEY`: Supabase → `petroleum-staging` → **API Keys** → the **secret** key. It lets Team make logins for new people.
- `ANTHROPIC_API_KEY`: the key the Ask bar uses today.
- `GEOCODIO_API_KEY`: the key the Ask bar uses for place names.

## 6. Sign in

Open the address from step 3.4, sign in with the login from step 4.1, and set up your authenticator app when asked. The map should show today's data and your layers.

## The switch-over

Done on 2026-11-27 (F-329): the loaders (all but Petrinex, prices, frac and land sales, which wait for a fix each) and the AER's twice-daily fetch run from this repository, and you switched them off in the GSS repository the same day, so two copies never load at once. Your remaining steps of that day (the address, and the old platform's way into the database with the two passwords) are in `docs/FEATURES.md`, "Waiting for the owner".
