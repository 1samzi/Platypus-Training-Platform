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

## Tested by
- `tests/integration/rls.test.ts`: cross-user reads, self-promotion, admin functions as a learner,
  anonymous access, admin without MFA, cross-organization access, self-change, last admin, audit
  immutability, deactivation of a live session, invite reuse/resend/revoke/expiry/mismatch.
- `tests/e2e/auth.spec.ts`: full browser flow on desktop and phone viewports.

## Secrets and private material
- `.env*` files are git-ignored except `.env.example` (no values).
- The handbook and `server-only-keys.json` live outside the repository and are also git-ignored by name.
