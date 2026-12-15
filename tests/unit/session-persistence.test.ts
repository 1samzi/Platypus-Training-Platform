import { describe, expect, it } from "vitest";
import { persistOptions, rememberUntil, REMEMBER_MS, sessionIsTooOld, UNREMEMBERED_MAX_MS } from "@/lib/session-persistence";

const now = 1_800_000_000_000;

describe("rememberUntil", () => {
  it("accepts a future expiry within 30 days", () => {
    expect(rememberUntil(String(now + 1000), now)).toBe(now + 1000);
  });
  it.each([undefined, "", "abc", String(now - 1), String(now + REMEMBER_MS * 2)])("rejects %s", (v) => {
    expect(rememberUntil(v, now)).toBeNull();
  });
});

describe("persistOptions", () => {
  it("makes auth cookies last until the remember expiry", () => {
    expect(persistOptions({ maxAge: 34560000, path: "/" }, now + 3600_000, now)).toEqual({ maxAge: 3600, path: "/" });
  });
  it("turns auth cookies into browser-session cookies when not remembered", () => {
    expect(persistOptions({ maxAge: 34560000, expires: new Date(), path: "/" }, null, now)).toEqual({ path: "/" });
  });
  it("keeps cookie deletions intact", () => {
    expect(persistOptions({ maxAge: 0 }, null, now)).toEqual({ maxAge: 0 });
  });
});

describe("sessionIsTooOld", () => {
  it("caps remembered sessions at 30 days and others at 12 hours", () => {
    expect(sessionIsTooOld(new Date(now - REMEMBER_MS + 1000), true, now)).toBe(false);
    expect(sessionIsTooOld(new Date(now - REMEMBER_MS - 1000), true, now)).toBe(true);
    expect(sessionIsTooOld(new Date(now - UNREMEMBERED_MAX_MS - 1000), false, now)).toBe(true);
    expect(sessionIsTooOld(new Date(now - 60_000), false, now)).toBe(false);
  });
});
