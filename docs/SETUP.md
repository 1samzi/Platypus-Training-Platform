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

## Admin recovery

If an admin loses their authenticator, another admin cannot reset it from the app yet. Remove the
factor from Supabase Studio (Authentication → Users → the user → MFA factors), and the admin will be
asked to enrol again at next sign-in.

## Not yet configured (needed for staging)

- Hosted Supabase project for staging, with its own keys in Vercel environment variables
- SMTP or email provider for password-reset and invitation emails
- Vercel project and domain
