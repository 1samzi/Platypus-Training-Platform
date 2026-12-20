# Access control

Defence in depth: the proxy redirects signed-out visitors, every page and server action re-checks the
member on the server, and Postgres row level security enforces the same rules in the database.

## Identity
- Invite-only. Public sign-up is disabled in Supabase Auth.
- `memberships` holds role (`admin`, `sales`, `tech`) and `active`. Nobody can change their own role or
  access; only an MFA-verified admin can change another member, through audited database functions.
- The organization always keeps at least one active admin (database trigger).

## Sessions
- `getUser()` validates the session with the auth server on each request, so deleted sessions fail.
- Deactivation: `set_member_active` flips `active`, deletes the user's auth sessions (refresh tokens
  die), and the server bans the auth user. RLS already denies all data because every policy requires an
  active membership.

## Admin MFA
- Admins enrol an authenticator app (TOTP) on first sign-in and verify on every sign-in.
- Admin RLS checks require `aal2` in the JWT. An admin signed in with only a password sees learner-level data.

## Data API exposure
- All table privileges are revoked from `anon` and `authenticated`, then only `SELECT` (plus cohort
  writes for admins) is granted back, filtered by RLS.
- Mutations go through `SECURITY DEFINER` functions with `search_path = ''` that re-check authorization.
- `claim_invite` and `bootstrap_org` are executable only by the service role.
- The service (secret) key is used only in server code (`src/lib/supabase/admin.ts`, `server-only`).
- Audit events are append-only (update/delete/truncate are blocked by triggers).

## Invitation tokens
- 256-bit random, URL-safe; only the SHA-256 hash is stored.
- Single use, 7-day expiry (72 hours for the bootstrap admin), revoked by resend or revoke.
- Accepting creates the auth user then atomically claims the invite; if the claim fails, the user is deleted.

## Quiz answers and grading
- Correct answers and explanations live in `question_keys`, which has no grants for browser roles at
  all. Learners read only `questions` (prompt and options), and only for course versions they are
  assigned.
- Grading runs in the database (`submit_attempt`). Each attempt carries a request key, so a double
  submit is stored once. Attempts cannot be edited or deleted. Explanations are returned only for a
  passing attempt.
- Learners cannot write progress or attempt rows directly; they call functions that only ever move
  their own record forward.
- Published course versions, their lessons, questions and keys are read-only (enforced by triggers).

## Paths, reviews and clearance
- Prerequisite locks are checked inside every learner progress, quiz and evidence function, not
  only in the page.
- Learners cannot write evidence status, reviews, approvals or clearances; only the review and
  revoke functions can, and only for an admin with MFA. Reviewers cannot review their own work.
- Reviews are immutable. Clearance is issued by the database, once per path assignment.
- The CSV export is an admin-only route that uses the same row-level security as the dashboard.
- The starter import function can be called only with the secret key (no browser role has access).

## Library, daily cards and reminders
- Learners read only published library items for their role; drafts and other roles' items are a
  404 even by direct URL. Only admins write items, shelves and daily cards.
- Items cannot be published until their rights are confirmed; videos are limited to YouTube and
  Vimeo; links must be https.
- Saved items, the verse preference and reminders are private to their owner. Admins cannot read
  them. Learners can only mark their reminders read; they cannot create or edit them.
- Learners never read the daily table; `daily_card()` returns only today's card. Verse text is
  returned only when permission for that translation is recorded as confirmed.
- Nothing in these tables feeds completion, progress or clearance.

## Files and certificates
- Files are in a private storage bucket with no access policies: no browser role can list, read or
  sign objects, and there are no public URLs. The server signs a two-minute link only after
  row-level security shows the person may see the file (`/files/<id>`, never cached).
- Learners see a lesson's files only when assigned that course version and the course is unlocked;
  sign-off photos only their own. Admins see their organization's files.
- Uploads go to one-time signed upload URLs for a path the database chose. Nothing is readable
  until the server has checked the stored bytes: only real PDF, JPEG, PNG and WebP files; PDFs with
  scripts, launch actions, attachments or forms are refused; images are decoded and re-saved
  (hidden content and location data removed). The bucket also enforces type and a 10 MB limit.
- Only admins add lesson files, only to drafts; published files are frozen by a trigger. Learners
  add photos only to their own sign-off; submitted photos become part of the review record.
- Certificates are readable only by the learner and admins (`certificate()` returns nothing to
  anyone else); the revoke reason is admin-only. There is no public verification page.
- The housekeeping job is callable only with `CRON_SECRET`; its database function only with the
  secret key.

## XP, badges and leaderboard
- XP, streaks and badges are computed in the database from completion records, quiz attempts,
  sign-offs and clearances; nothing is accepted from the browser. Training days are recorded by
  triggers only for the learner's own actions.
- `my_gamification()` returns only the caller's own numbers; `member_gamification()` only to admins
  of that organization. Only admins can change course or path XP (column grant + RLS).
- `cohort_leaderboard()` returns, for learners, only cohorts they belong to, and per person only
  name, role, XP, badge count and streak (no ids, emails or training detail). Admins also get member
  ids to open the person page. This is a deliberate exception to "learners see only their own data"
  (RC-3).

## Tested by
- `tests/integration/files-certificates.test.ts`: upload permissions, type and size limits,
  disguised files, PDFs with scripts (plain, escaped, compressed), image re-saving without metadata,
  visibility by assignment, role and lock, private bucket, frozen published files, shared objects
  across versions, photo ownership and limits, certificate numbering, access and revocation,
  housekeeping.
- `tests/e2e/files.spec.ts`: the Milestone 5 acceptance flow (PDF open by the assigned rep, 404 for a
  technician by direct URL, sign-off photo, certificate), keyboard-only use at 360px, video resume
  and a blocked embed.
- `tests/integration/daily-use.test.ts`: role/draft visibility, rights and URL rules, private saved
  items and preferences, Calgary-midnight rotation, dated overrides, verse permission, reminders
  once per event and owner-only, deactivated users, starter library import.
- `tests/e2e/daily-use.spec.ts`: the Milestone 4 acceptance flow on desktop and phone.
- `tests/integration/paths.test.ts`: locks, cycles, audience assignment, shared-course reuse,
  cross-role isolation, evidence and review rules, exactly-one clearance, revocation.
- `tests/integration/starter-import.test.ts`: all-or-nothing validation, no duplicates on re-run.
- `tests/e2e/paths.spec.ts`: the Milestone 3 acceptance flow and admin-only routes.
- `tests/integration/courses.test.ts`: answer keys unreadable by learners, unassigned content hidden,
  forged scores and completions refused, duplicate submissions, pass/fail at 80%, immutability of
  attempts and published versions, version pinning, private notes.
- `tests/e2e/course.spec.ts`: the Milestone 2 acceptance flow, including a check that the lesson page
  sent to the learner contains no answers or explanations.
- `tests/integration/rls.test.ts`: cross-user reads, self-promotion, admin functions as a learner,
  anonymous access, admin without MFA, cross-organization access, self-change, last admin, audit
  immutability, deactivation of a live session, invite reuse/resend/revoke/expiry/mismatch.
- `tests/e2e/auth.spec.ts`: full browser flow on desktop and phone viewports.

## Secrets and private material
- `.env*` files are git-ignored except `.env.example` (no values).
- The handbook and `server-only-keys.json` live outside the repository and are also git-ignored by name.
