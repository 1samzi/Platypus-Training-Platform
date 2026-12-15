import { describe, expect, it } from "vitest";
import { landingFor, safeNextPath } from "@/lib/roles";

describe("safeNextPath", () => {
  it("accepts same-site relative paths", () => {
    expect(safeNextPath("/sales")).toBe("/sales");
  });
  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "sales", 42, undefined])(
    "rejects %s",
    (v) => expect(safeNextPath(v)).toBeNull(),
  );
});

describe("landingFor", () => {
  it("sends each role to its own home by default", () => {
    expect(landingFor("sales")).toBe("/sales");
    expect(landingFor("tech")).toBe("/tech");
    expect(landingFor("admin")).toBe("/admin");
  });
  it("never lets a learner land in another role's area", () => {
    expect(landingFor("sales", "/tech")).toBe("/sales");
    expect(landingFor("tech", "/admin/people")).toBe("/tech");
  });
  it("keeps deep links inside the member's own area", () => {
    expect(landingFor("admin", "/admin/people")).toBe("/admin/people");
    expect(landingFor("sales", "/training")).toBe("/training");
  });
  it("ignores open redirects", () => {
    expect(landingFor("sales", "//evil.example")).toBe("/sales");
  });
});
