# Decisions

Recorded so that no requirement changes silently. "Spec" means `Academy_Handbook.html` (authoritative)
and `engineering.md`.

| ID | Date | Decision | Why |
|---|---|---|---|
| D-001 | 2026-12-15 | Primary actions use marigold `#F2B544` (hover `#E0A02F`) with forest text, replacing the spec's blush pink. Overdue uses terracotta `#C8553D`; pending/in-review uses slate `#E3ECF5`/`#2F4A66`; mint stays for progress and approval. Pink is kept only for the platypus mascot. | Owner preference (15 Dec 2026). Stronger call-to-action against forest green; keeps submitted (slate) visibly different from approved (mint). |
| D-002 | 2026-12-15 | Invitations use our own `invites` table with a SHA-256-hashed, single-use, expiring token. The auth user is created only when the invite is accepted. | Spec requires single-use expiring invites where resend/revoke invalidates the old token; Supabase's built-in invite creates the user up front, making revocation awkward. |
| D-003 | 2026-12-15 | Role and active status are read from `memberships` on every request and in every RLS policy, never from JWT claims. Deactivation also deletes the user's auth sessions and bans the auth user. | Spec: "Only the stored role controls access" and "Support immediate deactivation". JWT claims would stay valid until expiry. |
| D-004 | 2026-12-15 | One membership per login (`unique (user_id)`) in addition to the spec's `unique (org_id, user_id)`. | v1 is a single organization. Simplifies helpers; can be relaxed later with a migration. |
| D-005 | 2026-12-15 | Admin privileges in the database require an MFA-verified session (`aal2`), not just the admin role. | Spec requires admin MFA; enforcing it in RLS means a stolen password alone cannot read or change team data. |
| D-006 | 2026-12-15 | Next.js `cacheComponents` is off; pages render per request. | Every page depends on the signed-in member, and private session caching would conflict with immediate deactivation. |
| D-007 | 2026-12-15 | Learners who open the other learner area are redirected to their own home; non-admins opening `/admin` get a 403 page. Mutations return 403-equivalent errors. | Spec: redirect mistaken entries to the authorized home; engineering contract: 403 for denied. |
| D-008 | 2026-12-15 | Milestone 1 creates only the tables it needs (organizations, memberships, cohorts, cohort_members, invites, audit_events). Course, progress and review tables arrive with Milestones 2–3. | Avoid premature schema; each milestone ships its own migration. |
| D-009 | 2026-12-15 | Until photography is supplied, login entrances use tinted panels and the logo is a placeholder SVG mark. | No photo or logo files in the package (mockups only). Admin-replaceable media is a later milestone. |
| D-010 | 2026-12-15 | Modules are matched to quiz answers by their `id` field (E01, S01, T01…). | `modules.json` has no `code` field; engineering.md says "code". Same values. |
| D-011 | 2026-12-15 | **Curriculum is admin-defined, not fixed.** The 32 modules in `modules.json` become an optional, draft *starter template* that an admin may import, edit, reorder, ignore or delete. Admins create and maintain paths, courses, modules and lessons; choose audience (role, cohort or person); set order, prerequisites, required/optional, due dates, pass mark, practice and sign-off requirements; and choose which assessments gate "Field ready" for each path. Nothing in code assumes specific module codes (E01/S15/T14) or a specific "Everyone" path. | Owner direction (15 Dec 2026): the training plan is not mapped out yet. The spec already requires "all training content editable without code"; this extends it to the structure of the curriculum and the clearance rules. See "Requirement changes" below. |

## Requirement changes

### RC-1 (15 Dec 2026): admin-customizable training plan
Source: owner, via project lead. The owner has not yet provided a training plan.

| Area | Spec as written | Now |
|---|---|---|
| Curriculum | Seed the ordered outline / import all 32 modules | Admins build the curriculum. The 32 modules are an optional starter template, imported as drafts only on request, never overwriting admin edits. |
| Paths | Everyone → both paths; Sales; Technician | Admins create any number of paths and choose who they apply to (role, cohort, individual). Shared content is reused across paths rather than hard-coded. |
| Field ready | All required lessons + final practical (S15 / T14) | Same rule, but the admin marks which practical(s) are final for each path. |
| Completion rules | Default 80% pass mark, configurable | Unchanged, now also editable per lesson by admins (acknowledgement, practice, quiz, sign-off). |
| Roles | admin, sales, tech | Unchanged. Roles control access; training audiences are configured separately. |

Effect on milestones:
- **M2** still proves the full flow with one course (S02 Body language), but the admin builds it in the course builder; it is not hard-coded.
- **M3** delivers path/course management, audiences, prerequisites and configurable clearance rules. The 32-module import becomes an optional "Load starter template" action.
- **M1** is unaffected.

## Open questions for the owner

1. Email provider for invitations and password resets at staging (e.g. Resend or company SMTP).
2. Bible translation with usage permission for verse text (needed in Milestone 4; `resources.json` has references only).
3. Real logo and role photography files.
