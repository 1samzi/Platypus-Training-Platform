export const NOTICES: Record<string, { tone: "info" | "success" | "warning"; text: string }> = {
  inactive: { tone: "warning", text: "This account is not active. Contact your Platypus admin." },
  expired: { tone: "info", text: "For your security, please sign in again." },
  "signed-out": { tone: "info", text: "You have been signed out." },
  "link-expired": { tone: "warning", text: "That link is invalid or has expired. Request a new one." },
  "password-updated": { tone: "success", text: "Password updated. Sign in with your new password." },
  "reset-sent": {
    tone: "success",
    text: "If that email belongs to an active account, a reset link is on its way.",
  },
};

export function noticeFor(key: unknown) {
  return typeof key === "string" ? NOTICES[key] : undefined;
}
