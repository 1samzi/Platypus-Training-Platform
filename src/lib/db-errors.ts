export type DbError = { message?: string; hint?: string | null; code?: string } | null | undefined;

const MESSAGES: Record<string, string> = {
  forbidden: "You do not have permission to do that.",
  not_found: "That record could not be found.",
  already_member: "That email already belongs to a team member.",
  invalid_cohort: "Choose a valid cohort.",
  invalid_ttl: "Choose a valid expiry.",
  invite_closed: "That invitation is no longer open.",
  invite_invalid: "This invitation is invalid, expired, revoked or already used.",
  invite_mismatch: "This invitation does not match the account.",
  self_change: "You cannot change your own role or access. Ask another admin.",
  last_admin: "The academy must keep at least one active admin.",
  locked: "Finish the earlier courses first. This one is still locked.",
  version_frozen: "This version is published and locked. Start a new draft to change it.",
  stale: "This changed somewhere else. Refresh and try again.",
};

export function friendlyDbError(error: DbError, fallback = "Something went wrong. Please try again."): string {
  if (!error) return fallback;
  if (error.hint && MESSAGES[error.hint]) return MESSAGES[error.hint];
  if (error.code === "23505") return "That already exists.";
  return fallback;
}
