# Online trial for the partner

A separate copy on free plans, with made-up people only. It is not the real site: when the trial
ends, delete both projects. Real staff and real training never go in it.

| Needs the owner (accounts, sign-in) | Scripted |
|---|---|
| Supabase account and project | Tables, sign-in settings, demo people, quotes |
| Netlify account, connected to the GitHub repository | Build settings, daily job |

## 1. Supabase

1. Create a free project named `platypus-trial`, region Canada (Central). Save the database password.
2. Sign the command-line tool in, then link and create the tables:

```powershell
pnpm exec supabase login
```

```powershell
pnpm exec supabase link --project-ref <project ref>
```

```powershell
pnpm exec supabase db push --remote
```

3. In Supabase → Authentication: turn off new sign-ups, set the Site URL to the Netlify address, and
   add `https://<name>.netlify.app/auth/confirm` to the redirect URLs.

## 2. Settings

```powershell
pnpm trial:env --project <project ref> --url https://<name>.netlify.app
```

This writes `.env.trial` for the site and `.env.trial-login` with a new password for the made-up
people. Git ignores both. Never commit or email `.env.trial`.

## 3. Netlify

1. Add a new project from the GitHub repository. `netlify.toml` holds the build settings.
2. Project configuration → Environment variables → import the contents of `.env.trial`. Mark
   `SUPABASE_SECRET_KEY` and `CRON_SECRET` as secret.
3. Deploy. Under Functions, `housekeeping` should show as scheduled.

## 4. People and quotes

Creates the partner's admin invitation (a link that works once, for 72 hours), then the demo people
and quotes. The invitation comes first because it creates the organization.

```powershell
pnpm exec tsx --env-file=.env.trial scripts/setup-admin.ts --org "Platypus Window Wash" --email <partner email> --name "<Partner name>"
```

```powershell
pnpm exec tsx --env-file=.env.trial --env-file=.env.trial-login scripts/seed-demo.ts --trial --org "Platypus Window Wash"
```

```powershell
pnpm exec tsx --env-file=.env.trial scripts/import-quotes.ts --yes --org "Platypus Window Wash"
```

## 5. Check before sharing

- [ ] Riley can sign in, open a lesson and answer a quiz.
- [ ] The daily card shows a quote.
- [ ] A photo uploads with a sign-off, and an admin can approve it.
- [ ] Casey's certificate opens.
- [ ] A person who is not signed in only ever sees the sign-in page.

## Limits

- Netlify pauses the site until next month if the free credits run out. Check usage in the first week.
- No email service is connected, so share invitation links yourself and don't rely on password-reset
  emails.
