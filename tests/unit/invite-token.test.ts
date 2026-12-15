import { describe, expect, it } from "vitest";
import { generateInviteToken, hashInviteToken, isWellFormedInviteToken } from "@/lib/invite-token";

describe("invite tokens", () => {
  it("are 256-bit url-safe strings that pass the format check", () => {
    const t = generateInviteToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isWellFormedInviteToken(t)).toBe(true);
  });
  it("are unique", () => {
    const set = new Set(Array.from({ length: 1000 }, generateInviteToken));
    expect(set.size).toBe(1000);
  });
  it("hash to 64 hex chars that the database constraint accepts", () => {
    expect(hashInviteToken("abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashInviteToken("abc")).toBe(hashInviteToken("abc"));
    expect(hashInviteToken("abc")).not.toBe(hashInviteToken("abd"));
  });
  it("rejects malformed tokens before any lookup", () => {
    for (const bad of ["", "short", "a".repeat(44), "../../etc/passwd", null, 7]) {
      expect(isWellFormedInviteToken(bad)).toBe(false);
    }
  });
});
