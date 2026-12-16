import { describe, expect, it } from "vitest";
import { buildReport, csvCell, filterReport, toCsv, type ReportInput } from "@/lib/report";

const NOW = Date.parse("2027-03-10T12:00:00Z");

function input(): ReportInput {
  const req = (id: string, extra: Record<string, unknown> = {}) => ({
    id, title: `Lesson ${id}`, required: true, completed_at: null, last_opened_at: null, position: Number(id.slice(1)), ...extra,
  });
  return {
    members: [
      { id: "m1", name: "Avery", email: "a@x", role: "sales", cohort: "Spring", },
      { id: "m2", name: "Jordan", email: "j@x", role: "sales", cohort: "Spring" },
      { id: "m3", name: "Casey", email: "c@x", role: "tech", cohort: null },
      { id: "m4", name: "Riley", email: "r@x", role: "tech", cohort: "Fall" },
    ],
    enrollments: [
      { id: "e1", membership_id: "m1", required: true, course_title: "Doorstep", assigned_at: "2027-01-01", due_at: "2027-03-01T00:00:00Z", completed_at: null,
        requirements: [req("r0", { completed_at: "2027-02-01T00:00:00Z", last_opened_at: "2027-02-01T00:00:00Z" }), req("r1")] },
      { id: "e2", membership_id: "m2", required: true, course_title: "Doorstep", assigned_at: "2027-01-01", due_at: null, completed_at: "2027-02-02",
        requirements: [req("r2", { completed_at: "2027-02-02T00:00:00Z" })] },
      { id: "e3", membership_id: "m4", required: true, course_title: "Safety", assigned_at: "2027-01-01", due_at: "2027-04-01T00:00:00Z", completed_at: null,
        requirements: [req("r3", { last_opened_at: "2027-03-01T00:00:00Z" })] },
      { id: "e4", membership_id: "m4", required: false, course_title: "Extra", assigned_at: "2027-01-01", due_at: "2027-01-01T00:00:00Z", completed_at: null,
        requirements: [req("r4")] },
    ],
    attempts: [],
    evidence: [
      { membership_id: "m4", requirement_id: "r3", status: "changes_requested", revision: 1, submitted_at: "2027-03-02T00:00:00Z" },
      { membership_id: "m4", requirement_id: "r3", status: "pending", revision: 2, submitted_at: "2027-03-03T00:00:00Z" },
    ],
    clearedMemberIds: new Set(["m2"]),
    lockedEnrollmentIds: new Set(),
    now: NOW,
  };
}

describe("buildReport", () => {
  const rows = buildReport(input());
  const by = (id: string) => rows.find((r) => r.membershipId === id)!;

  it("computes progress, overdue and next blocker", () => {
    expect(by("m1")).toMatchObject({ percent: 50, overdue: true, status: "in_progress", nextBlocker: "Doorstep: Lesson r1" });
  });
  it("marks cleared and unassigned people", () => {
    expect(by("m2").status).toBe("cleared");
    expect(by("m3")).toMatchObject({ status: "unassigned", percent: null });
  });
  it("uses the latest evidence revision and ignores optional courses for overdue", () => {
    expect(by("m4")).toMatchObject({ status: "waiting_review", pendingReviews: 1, overdue: false, nextBlocker: "Waiting for review: Lesson r3" });
    expect(by("m4").lastActivity).toBe("2027-03-03T00:00:00Z");
  });
  it("filters by role, cohort, status and overdue", () => {
    expect(filterReport(rows, { role: "tech" }).map((r) => r.membershipId)).toEqual(["m3", "m4"]);
    expect(filterReport(rows, { status: "overdue" }).map((r) => r.membershipId)).toEqual(["m1"]);
    expect(filterReport(rows, { cohort: "Spring", status: "cleared" }).map((r) => r.membershipId)).toEqual(["m2"]);
  });
});

describe("CSV", () => {
  it("escapes formulas, quotes and commas", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell(null)).toBe("");
  });
  it("has one line per row matching the filtered list", () => {
    const rows = filterReport(buildReport(input()), { role: "sales" });
    const csv = toCsv(rows);
    expect(csv.startsWith("﻿Name,Email")).toBe(true);
    expect(csv.trim().split("\r\n")).toHaveLength(1 + rows.length);
  });
});
