import { describe, expect, it } from "vitest";
import { CohortSchema, InviteSchema, SetPasswordSchema } from "@/lib/validation";

describe("InviteSchema", () => {
  it("normalizes email and trims names", () => {
    const r = InviteSchema.parse({ email: "  Jordan@Example.COM ", displayName: " Jordan Lee ", role: "sales", cohortId: "" });
    expect(r).toEqual({ email: "jordan@example.com", displayName: "Jordan Lee", role: "sales", cohortId: null });
  });
  it("rejects unknown roles (no self-assigned or invented roles)", () => {
    expect(InviteSchema.safeParse({ email: "a@b.co", displayName: "A", role: "owner" }).success).toBe(false);
  });
  it("rejects a malformed cohort id", () => {
    expect(InviteSchema.safeParse({ email: "a@b.co", displayName: "A", role: "tech", cohortId: "1; drop" }).success).toBe(false);
  });
});

describe("SetPasswordSchema", () => {
  it("requires 10+ chars with letters and digits, and a matching confirmation", () => {
    expect(SetPasswordSchema.safeParse({ password: "short1", confirm: "short1" }).success).toBe(false);
    expect(SetPasswordSchema.safeParse({ password: "onlyletters", confirm: "onlyletters" }).success).toBe(false);
    expect(SetPasswordSchema.safeParse({ password: "goodpass123", confirm: "goodpass124" }).success).toBe(false);
    expect(SetPasswordSchema.safeParse({ password: "goodpass123", confirm: "goodpass123" }).success).toBe(true);
  });
});

describe("CohortSchema", () => {
  it("accepts an optional ISO date", () => {
    expect(CohortSchema.parse({ label: "Spring", startDate: "" })).toEqual({ label: "Spring", startDate: null });
    expect(CohortSchema.safeParse({ label: "Spring", startDate: "May 1" }).success).toBe(false);
  });
});
