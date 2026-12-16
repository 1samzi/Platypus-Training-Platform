# Decisions

Recorded so that no requirement changes silently. "Spec" means `Academy_Handbook.html` (authoritative)
and `engineering.md`.

| ID | Date | Decision | Why |
|---|---|---|---|
| D-001 | 2026-12-15 | *(Actions superseded by D-027.)* Primary actions use marigold `#F2B544` (hover `#E0A02F`) with forest text, replacing the spec's blush pink. Overdue uses terracotta `#C8553D`; pending/in-review uses slate `#E3ECF5`/`#2F4A66`; mint stays for progress and approval. Pink is kept only for the platypus mascot. | Owner preference (15 Dec 2026). Stronger call-to-action against forest green; keeps submitted (slate) visibly different from approved (mint). |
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
| D-012 | 2026-12-15 | **Remember this device for 30 days.** Optional checkbox at sign-in and invite acceptance. Remembered: auth cookies last 30 days. Not remembered: browser-session cookies. The server also caps session age from `auth.sessions.created_at` (30 days remembered, 12 hours otherwise), so editing cookies cannot extend access. An admin's verified second factor lasts for the session, so a remembered admin device is not asked for a code again until the 30 days end. Deactivation still ends every session at once. | Owner request (15 Dec 2026). |
| D-013 | 2026-12-15 | Logo redrawn as vector SVG (`public/brand/platypus-mark.svg`, also the favicon) from the supplied artwork; stacked lockup on the desktop rail. Role photos remain tinted placeholders. | Owner request; no photo assets yet. |
| D-014 | 2026-12-15 | After a quiz attempt the learner sees their score and which questions were right or wrong. The correct answers and explanations are shown only once they pass. Retries are unlimited; a later failed attempt never undoes a pass. | Spec: never expose answer keys before grading, and give feedback after a failed attempt. Showing the correct options after a fail would let anyone pass on the second try. |
| D-015 | 2026-12-15 | Publishing freezes a course version. Editing a published course creates a new draft version (v2, v3…). People already assigned stay on their version; new assignments get the latest published one. Notes follow the lesson across versions. | Spec: preserve course versions so existing records stay accurate. |
| D-016 | 2026-12-15 | Lesson reading text is plain text with light formatting (blank line = paragraph, "## " heading, "- " bullets), shown as text and never as HTML. Video must be a YouTube or Vimeo https link, embedded through a privacy-friendly player with an "open in a new tab" fallback. Video watching is not tracked; completion uses the reading acknowledgement, practice and quiz. | Safe against injected markup with no sanitizer; keeps authoring simple on a phone. A richer editor can come later. |
| D-017 | 2026-12-15 | A lesson is complete when every rule the admin turned on is met: read acknowledgement, recorded practice, and (if it has questions) a quiz pass at the course pass mark. Progress = completed required lessons ÷ assigned required lessons, rounded down; 100% only when all are done. | Spec completion and progress rules; rules are per lesson per RC-1. |
| D-018 | 2026-12-15 | Learner notes are private to the learner; admins cannot read them. | Engineering: "Keep learner notes private." |
| D-019 | 2026-12-15 | Paths are ordered lists of courses. Assigning a path creates one course enrollment per course, reusing any the person already has, so shared courses (the "Everyone" ones) are assigned and completed once. Assignment targets people, a role and/or a cohort. | Spec: "Assign E01–E03 once"; assign by person, role or cohort; avoid duplicates. |
| D-020 | 2026-12-15 | Prerequisites are set per course in a path. A new course defaults to requiring the one before it (sequential unlocking); admins can untick or add any others (parallel). Loops are rejected. Locks are enforced in the database, and every lock tells the learner which course unlocks it. Lessons inside an unlocked course are not locked. | Spec launch default is sequential with admin-set parallel prerequisites; "Explain every lock". |
| D-021 | 2026-12-15 | Practical sign-off is a lesson setting with an optional checklist (rubric). Evidence is text for now. It can be submitted only after the reading, practice and quiz, one pending revision at a time. Approval needs every checklist item; a revision request needs a comment. One decision per revision; decisions cannot be changed. File uploads for evidence and lesson materials are deferred until private storage with file checks is set up. | Spec review rules. Uploads need malware scanning and signed reads, which are a separate piece of work. |
| D-022 | 2026-12-15 | "Field ready" (clearance) is per path: completing every required course in a path marked "clears for field work" issues exactly one clearance. Optional courses never block it. Revoking needs a reason and keeps the history. This replaces marking a specific final practical (RC-1): the final practical is simply a required course with a sign-off. | Same outcome as the spec's S15/T14 rule, with less to configure. |
| D-023 | 2026-12-15 | Dashboard counts: active learners, distinct overdue learners, open (pending) evidence revisions, and field-ready learners. The table and CSV come from one calculation; CSV cells that start with = + - @ are prefixed so spreadsheets do not run them. | Spec dashboard and export rules. |
| D-024 | 2026-12-15 | The 32-module starter template is imported only by a server-side script (`pnpm import:starter`) as draft courses and draft "Sales onboarding" / "Technician onboarding" paths, in one transaction. Existing codes are skipped, so re-running changes nothing. Technician modules are labelled as needing company procedures before publishing. | Spec import contract, under RC-1. |
| D-025 | 2026-12-15 | Moving people already assigned to a newer path or course version ("explicit migration") is not built yet. They stay on their version. | Deferred; needs an agreed preview screen. Listed in open items. |
| D-026 | 2026-12-15 | Supplied wordmarks replace the typeset name. Script is the primary lockup (sign-in page, desktop rail); Horizontal is used in tight spots (phone top bar, role sign-in, MFA, invite). The vector mascot stays as the favicon and beside the wordmark. Files in `public/brand/` are rebuilt from the "-White" originals in `design/logos/` by `pnpm brand:build`, in two tones: forest + pink for light pages, ivory + pink for the forest navigation. Sport, Stacked and Varsity are built too, ready to swap in. | Owner supplied logos. The supplied "-Transparent" exports carry background-removal speckle, so they are kept locally but not committed or used. |
| D-027 | 2026-12-15 | Primary actions return to pink, matching the logo. Buttons, the active rail item and the skip link use `#CF3468` (hover `#B9285A`) with white text (4.8:1). Soft highlights and draft/cohort badges use `#FBD3DF` with forest text. On the forest bars, active text and focus rings use the lighter `#F48FB1` (5.5:1). Terracotta overdue, slate pending and mint done are unchanged. | Owner request. The logo pink `#E84F7E` is 3.6:1 with white text and 3.4:1 with forest, below WCAG AA, so actions use a slightly deeper shade of it. |
| D-028 | 2026-12-18 | Library: admins manage shelves (the six from the spec are created for every organization and can be renamed, added or removed when empty) and items with format, audience, rights and status. Items cannot be published while rights are "not confirmed". Learners see only published items for their role, search and filter in the page, and save items privately. File uploads remain tracked (D-021); items are links, YouTube/Vimeo videos or written takeaways. | Spec: shelves, filters, saved items, rights before publishing, "never copy entire third-party books or videos". |
| D-029 | 2026-12-18 | Daily cards: the database picks one card per Calgary calendar day: a published dated card for that day (role-specific before "everyone"), otherwise the published rotation in order. The same day always gives the same card; no card means the section is hidden. Verse text is shown only when its permission is recorded as confirmed, otherwise the reference only. No NIV text is loaded. | Spec and handbook: stable per day, override beats rotation, references until permitted text is loaded. Open question 2 (Biblica permission). |
| D-030 | 2026-12-18 | Verse preference defaults to showing verses and can be turned off in Settings or from the card. The choice is private (admins cannot read it) and never touches training. | Spec: optional, private, unrelated to progress. Owner prefers including verses. |
| D-031 | 2026-12-18 | Reminders are in-app only and generated from current state when a learner opens the app: assignment, one day before due, after the deadline, review decision and clearance. Each is created exactly once (dedupe key). A path is one reminder; courses inside it are not repeated. No scheduler or email is needed. | Spec: in-app reminders once per event, email for invitations only. Learners only see reminders inside the app, so generating on visit is equivalent and avoids a background job. |
| D-032 | 2026-12-18 | Calgary time: Alberta stays on UTC-6 all year from 1 Nov 2026 (IANA tzdata 2026c). The database already applies this; the app no longer trusts the runtime for dates after that point (Node here ships tzdata 2026b and still says UTC-7). Due dates saved before this fix with the old offset were moved back one hour (migration 20261218000200). | Found while testing the Calgary-midnight rotation: the app and database disagreed by an hour. |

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
2. **Bible verses (Milestone 4): owner prefers NIV.** NIV is copyrighted by Biblica. Its general
   permission allows quoting up to 500 verses without written permission, with the required copyright
   notice, as long as they are not a whole book or 25% of the work; other commercial and digital uses
   need permission from Biblica. A daily-verse rotation stays well under 500 verses, but because this
   is a company app, confirm with Biblica (biblica.com/permissions) before launch. Until then the app
   stores each verse with translation, source and permission status (as the spec requires) and shows
   reference-only cards for any verse without confirmed permission.
3. Real logo files and role photography: not available yet (placeholders in use).
4. Supabase plan: authenticator-app (TOTP) MFA is included on all plans, including Free. Only
   phone/SMS MFA is a paid add-on. Plan choice can be settled at staging (Free is enough to start;
   Pro adds daily backups and no project pausing, which matter for production).

## Not yet built (tracked)

- File uploads (evidence photos/PDFs, lesson materials) with private storage, type checks and
  malware scanning before access. Evidence is text until then (D-021).
- Moving already-assigned people to a newer course or path version (D-025).
- Courses page tabs (drafts / published / archived) and "duplicate course".
