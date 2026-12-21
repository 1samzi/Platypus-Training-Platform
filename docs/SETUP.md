# Local setup

## Prerequisites

- Node.js 22 or 24 LTS and pnpm 11
- Docker Desktop (runs the local Supabase stack). On Windows this needs WSL 2. If `docker` is not
  found right after installing, open a new terminal so PATH picks it up.

## First run

```powershell
pnpm install
pnpm db:start        # starts local Supabase in Docker and applies supabase/migrations
pnpm db:env          # writes .env.local from the running local stack
pnpm setup:admin --org "Platypus Window Wash" --email you@example.com --name "Your Name"
pnpm dev
```

`setup:admin` prints a single-use invitation link (valid 72 hours). Open it, choose a password, then
set up an authenticator app. Admin pages require that second factor on every sign-in.

Local services:

| Service | URL |
|---|---|
| App | http://localhost:3000 |
| Supabase Studio | http://127.0.0.1:54323 |
| Captured emails (password resets) | http://127.0.0.1:54324 |

## Inviting people

Admin → People → Invite a person. The app shows the invitation link to copy and send. Each link works
once, expires after 7 days, and is cancelled if you create a new one for the same email or revoke it.
(Sending invitations by email is configured at staging; see "Not yet configured".)

## Demo data (local only)
`pnpm seed:demo` adds five fictional people, cohorts, a demo course, two demo paths, a sign-off
waiting for review, one field-ready technician, a few library items (one saved by Avery) and a
three-card daily rotation to your local organization. It refuses to run
against anything but the local database and is safe to re-run. Demo people sign in at
`/login/sales` or `/login/tech` with their `@demo.platypus.local` email and the password in
`scripts/seed-demo.ts`. Never run it against staging or production.

## Starter template (optional)
`pnpm import:starter --org "Platypus Window Wash"` imports the 32 supplied modules from
`../modules.json` and `../server-only-keys.json` as draft courses plus two draft paths, and
`../resources.json` as draft library items (books, video candidates for owner review) and a draft
seven-day daily rotation with verse references only. Review, confirm rights, edit and publish them
in the app. Re-running skips what already exists. For a hosted database add
`--yes`.

## Quote library
`pnpm import:quotes --org "Platypus Window Wash"` loads `../daily-quotes.csv` (columns `id`, `theme`,
`reference`, `translation`, `verse`, `takeaway`), which the daily card draws from. The file stays
outside the repository. Re-running adds only new ids and never overwrites edits. For a hosted
database add `--yes`.

## Tests

```powershell
pnpm test               # unit tests (no database needed)
pnpm test:integration   # database security tests against the LOCAL stack only
pnpm exec playwright install chromium   # first time only
pnpm test:e2e           # browser tests, desktop and phone viewports
pnpm lint
pnpm typecheck
```

Integration and end-to-end tests create throwaway organizations and users in the local database and
refuse to run against anything other than localhost. `pnpm db:reset` wipes and re-applies migrations.

## Files, video and the daily job

- Uploaded files go to the private `academy-files` storage bucket, which the migrations create.
  Images are checked and re-saved with `sharp` (installed with the app).
- Lesson videos are unlisted YouTube (or Vimeo) links. Make sure "Allow embedding" is on for each
  video in YouTube Studio; otherwise the lesson shows "Video unavailable".
- `CRON_SECRET` (32+ random characters) protects the daily housekeeping job in `vercel.json`. To run
  it locally:

```powershell
curl.exe -H "Authorization: Bearer <your CRON_SECRET>" http://localhost:3000/api/cron/housekeeping
```

## Admin recovery

If an admin loses their authenticator, another admin cannot reset it from the app yet. Remove the
factor from Supabase Studio (Authentication → Users → the user → MFA factors), and the admin will be
asked to enrol again at next sign-in.

## Going live

See [DEPLOY.md](DEPLOY.md) for the deployment checklist and backups, and
[ADMIN-GUIDE.md](ADMIN-GUIDE.md) for day-to-day admin tasks.

## Not yet configured (needed for staging)

- Hosted Supabase project for staging, with its own keys in Vercel environment variables
- SMTP or email provider for password-reset and invitation emails
- Vercel project and domain
