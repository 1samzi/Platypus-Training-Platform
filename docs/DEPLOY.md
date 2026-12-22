# Deployment checklist

Production stays private until the owner approves going live. Work through this list for staging
first, then repeat it for production. For a quick trial with made-up people, see [TRIAL.md](TRIAL.md).

## Accounts and monthly cost (about 50 users)

| Service | Plan | Approx. US$/month |
|---|---|---|
| Vercel (hosting) | Pro: the free Hobby plan is for non-commercial use only | 20 |
| Supabase (database, sign-in, files) | Free to start (owner's choice). Pro adds daily backups and no pausing | 0 (25 on Pro) |
| Email for invitations and resets (for example Resend) | Free tier: 3,000 emails a month, 100 a day | 0 |
| Domain | A subdomain of the company domain, for example academy.… | 0 |

## 1. Supabase project

- [ ] Create the project in a Canadian or US region (Canada Central if available to the account).
- [ ] Apply the migrations from this repository:

```powershell
pnpm exec supabase link --project-ref <project ref>
```

```powershell
pnpm exec supabase db push --remote
```

- [ ] Check that the `academy-files` storage bucket exists and is **not public** (Storage → Buckets).
- [ ] Authentication → URL configuration: set Site URL to the app's address and add
      `https://<app address>/auth/confirm` to the redirect URLs.
- [ ] Authentication → SMTP: connect the email provider. Send a test password reset.
- [ ] Authentication → turn off public sign-ups (the app uses invitations only).
- [ ] Copy the project URL, the publishable key and the secret key for step 2.

## 2. Vercel project

- [ ] Import the GitHub repository and keep the project private (team members only).
- [ ] Set the environment variables, for Production and Preview separately:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  - `SUPABASE_SECRET_KEY`: server-only, never with a `NEXT_PUBLIC_` prefix.
  - `APP_URL`: the https address of the app.
  - `CRON_SECRET`: 32 or more random characters.
- [ ] Add the domain and confirm HTTPS works.
- [ ] Deploy. Under Settings → Cron Jobs, check that `/api/cron/housekeeping` is listed, then run it
      once and confirm the result is `{"ok":true,...}`.

## 3. First admin and content

- [ ] Create the first admin with `pnpm setup:admin`, pointed at the hosted project (see SETUP.md), and
      enrol their authenticator.
- [ ] Add a second admin, so a lost phone never locks everyone out.
- [ ] Optional: load the starter template with `pnpm import:starter --org "…" --yes`. Then review,
      edit and publish.
- [ ] Load the daily quotes with `pnpm import:quotes --org "…" --yes`.
- [ ] **Never run `pnpm seed:demo` here.** Confirm there are no `@demo.platypus.local` or
      `@test.platypus.local` accounts:

```sql
select email from memberships where email like '%.platypus.local';
```

## 4. Before inviting staff (acceptance)

- [ ] As an admin, upload a PDF to a sales lesson, publish, and assign the path to a test sales rep.
- [ ] The rep can open the PDF. A test technician gets "Page not found" for the lesson and the file
      address, even when pasting the link directly.
- [ ] A rep completes a lesson on a phone. Finish one assignment using only the keyboard.
- [ ] A lesson video plays inside the page and resumes where it stopped.
- [ ] A sign-off with a photo is approved, and the rep's certificate prints on one landscape page.
- [ ] Remove the test accounts (deactivate them) before real invitations go out.
- [ ] Confirm that `Academy_Handbook.html`, `server-only-keys.json` and the package ZIP are not in the
      repository or the deployment, and that nothing links to them.

## Backups

The Supabase Free plan has **no automatic backups**. Until the project moves to Pro, take a backup
once a week, and before any big change, then store it somewhere access is restricted. The data
includes learner records and photos, so never use a shared drive.

The database backup uses the Supabase CLI. Take the connection string from Supabase → Connect.

```powershell
pnpm exec supabase db dump --db-url "<connection string>" -f roles.sql --role-only
```

```powershell
pnpm exec supabase db dump --db-url "<connection string>" -f schema.sql
```

```powershell
pnpm exec supabase db dump --db-url "<connection string>" -f data.sql --use-copy --data-only
```

The file backup copies the stored files themselves (lesson PDFs and images, sign-off photos). Run it
with `.env.local` pointing at the hosted project:

```powershell
pnpm backup:files --out ../backups/2027-01-15/files
```

To restore into a new, empty project, run the three SQL files in order with `psql`. Use
`--single-transaction` and set `session_replication_role = replica` before loading `data.sql`. Then
upload the `files` folder back into the `academy-files` bucket with the same paths. Test a restore
into a scratch project once before launch.

On Supabase Pro, daily backups are automatic, kept 7 days. Keep a monthly manual backup anyway.

## Keeping it running

- **Daily:** the housekeeping job keeps a Free project from pausing and clears unfinished uploads.
  If the database has paused (Supabase emails about it), restore it from the Supabase dashboard.
- **Monthly:** check Supabase usage (database under 500 MB and files under 1 GB on Free) and review
  the admin list.
- **Before each change:** run the tests, take a backup, and deploy to staging first.
