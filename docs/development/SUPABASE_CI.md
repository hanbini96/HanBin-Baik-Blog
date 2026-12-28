# Supabase CI/CD (single project, free tier)

`.github/workflows/db.yml` handles all database and Edge Function changes.

| Trigger | Job | Touches production? | Secrets |
| --- | --- | --- | --- |
| Pull request (`supabase/**`) | `validate`: local Postgres on the runner, applies every migration, lints | No | None |
| Push to `main` (`supabase/**`) | `validate` → `deploy` | Yes (`production` environment) | Yes |
| Manual run | same as push | Yes | Yes |

PRs from forks can't read secrets on a public repo. The PR job needs none, so it
works for everyone and can never write to production.

## Required repo secrets

| Secret | Value |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Personal access token (Supabase → Account → Access Tokens) |
| `SUPABASE_PROJECT_REF` | Project ref (the `<ref>` in `<ref>.supabase.co`) |
| `PROD_DB_URL` | **Session pooler** string from Supabase → Connect → Session pooler, port **5432**, password URL-encoded: `postgresql://postgres.<ref>:<password>@aws-<n>-<region>.pooler.supabase.com:5432/postgres` |
| `TURNSTILE_SECRET` | Cloudflare Turnstile secret (synced to Edge Function secrets on deploy) |
| `GMAIL_RELAY_URL` | Apps Script relay web app `/exec` URL (optional; unset = no emails) |
| `GMAIL_RELAY_SECRET` | Shared secret; must equal `RELAY_SECRET` in the script's properties |
| `SITE_REBUILD_TOKEN` | Lets publishing start a site build, see below (optional; unset = scheduled builds only) |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `TURNSTILE_SITE_KEY` | Public values used by the Pages build |

Apps Script deploy secrets (`CLASPRC_JSON`, `APPS_SCRIPT_ID`, `APPS_SCRIPT_DEPLOYMENT_ID`) are documented in `docs/development/APPS_SCRIPT_RELAY.md`.

`STAGING_DB_URL` is no longer used and can be deleted.

Why the pooler: `db.<ref>.supabase.co` is IPv6-only unless you buy the IPv4
add-on, and GitHub-hosted runners only have IPv4. The shared pooler is IPv4 on
every plan.

## Rebuild on publish

The site is static, so a post gets its page only when the Pages workflow runs.
When a published post is saved, unpublished or deleted, the editor calls the
`rebuild-site` Edge Function. It asks the database whether the caller is an
owner, then starts the workflow. The GitHub token never reaches the browser.

1. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new):
   only this repository, with the single permission **Actions: Read and write**.
2. Save it as the repository secret `SITE_REBUILD_TOKEN`.
3. Run the **Supabase DB** workflow on `main`, which copies it to the function.

When the token expires, the editor says that a rebuild could not be started and
posts wait for the schedule. Create a new token and repeat steps 2 and 3.

## Supabase settings

- **Network Restrictions:** allow all IPv4 (or disable). GitHub runner IPs change
  every run. Restrictions only cover direct Postgres/pooler connections; the
  REST API and Edge Functions are public by design and protected by RLS.
- **Database password:** long and random; it only lives in `PROD_DB_URL`.
- **Never** store the `service_role` key in GitHub. Edge Functions get it from
  Supabase automatically.

## Migrations

- File names: `<YYYYMMDDHHMMSS>_<name>.sql`. The CLI uses the numeric prefix as
  the version, so every file needs a unique, increasing timestamp.
- Create new ones with `supabase migration new <name>`.
- The baseline schema was renamed from `00_*.sql` to `20250101000000…02`. Those
  objects already exist in production. On its first run, `deploy` sees the
  schema without a history row and records the three versions as applied
  instead of re-running them.

## One-time cutover

1. Supabase: Network Restrictions → allow all IPv4.
2. GitHub secrets: set `PROD_DB_URL` to the Session pooler string; delete
   `STAGING_DB_URL`.
3. Merge this workflow PR. The push run records the baseline history and
   applies nothing new.
4. Merge feature PRs. Each merge to `main` applies new migrations and deploys
   functions automatically.

If production has an approval rule on the `production` environment, approve the
`deploy` job when it pauses.

## Access control

Anyone can create an account, so being signed in grants nothing. Only emails in
`public.app_owners` can write posts or read drafts.

- `supabase/checks/access_control_test.sql` runs in CI and proves what a visitor,
  a stranger with an account, and the owner can do. Extend it with every new table
  or policy. Local databases only.
- `supabase/checks/production_audit.sql` is a read-only query for the live
  database's SQL Editor. It lists unknown accounts, posts not written by an owner,
  and rules that differ from this repo.
- Production dashboard, Authentication settings: new sign-ups off, email
  confirmation on, anonymous sign-ins off. `supabase/config.toml` affects local
  development only.

## Keep-alive

Free projects pause after about a week without activity. The Pages workflow
rebuilds on a schedule, and each build reads posts from Supabase, which keeps the
project awake. Don't remove that schedule unless something else hits the API.
