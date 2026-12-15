# Platypus Academy

Private, mobile-first training app for Platypus Window Wash (Calgary): sales training, technician
onboarding and an admin workspace.

Stack: Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage).

The functional spec lives **outside this repository** in `../Academy_Handbook.html` (authoritative),
with `../engineering.md` for the data and API contract. Those files contain quiz answers and must never
be committed here.

- [docs/SETUP.md](docs/SETUP.md) — local setup, first admin, tests
- [docs/DECISIONS.md](docs/DECISIONS.md) — decisions and deviations from the spec
- [docs/SECURITY.md](docs/SECURITY.md) — how access control works and how it is tested

## Status

| Milestone | Scope | State |
|---|---|---|
| 1 | Foundation, authentication, roles, invites, admin MFA, deactivation | In review |
| 2 | First complete course (S02) | Not started |
| 3 | Full training paths (32 modules) | Not started |
| 4 | Library, daily content, reminders | Not started |
