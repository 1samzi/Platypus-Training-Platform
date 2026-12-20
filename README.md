# Platypus Academy

Private, mobile-first training app for Platypus Window Wash (Calgary): sales training, technician
onboarding and an admin workspace.

Stack: Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage).

The functional spec lives **outside this repository** in `../Academy_Handbook.html` (authoritative),
with `../engineering.md` for the data and API contract. Those files contain quiz answers and must never
be committed here.

The training curriculum is **defined by admins in the app** (see DECISIONS.md D-011 / RC-1); the
supplied 32 modules are an optional starter template.

- [docs/SETUP.md](docs/SETUP.md) — local setup, first admin, tests
- [docs/DECISIONS.md](docs/DECISIONS.md) — decisions and deviations from the spec
- [docs/SECURITY.md](docs/SECURITY.md) — how access control works and how it is tested
- [docs/ADMIN-GUIDE.md](docs/ADMIN-GUIDE.md) — inviting people, building and assigning training, reviews, certificates
- [docs/DEPLOY.md](docs/DEPLOY.md) — deployment checklist, monthly costs and backups

## Status

| Milestone | Scope | State |
|---|---|---|
| 1 | Foundation, authentication, roles, invites, admin MFA, deactivation | Done |
| 2 | Course builder and first complete course (S02, built by an admin) | Done |
| 3 | Admin-defined paths, audiences, prerequisites, reviews, clearance; optional 32-module starter template | Done |
| 4 | Library (shelves, search, filters, saved items), daily cards with optional private verses, in-app reminders | Done |
| 5 | Private lesson files and sign-off photos (allowed types only), in-app YouTube with resume, printable certificates, daily housekeeping, pilot docs | Done |
| 6 | Trail-style redesign (mascot removed), XP per course and path, streaks, themed badges, cohort leaderboard | Built, awaiting review |
