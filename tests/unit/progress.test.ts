import { describe, expect, it } from "vitest";
import { isOverdue, nextDue, progressOf, resumeTarget, type EnrollmentLite } from "@/lib/progress";
import { isAllowedVideoUrl, toEmbedUrl } from "@/lib/video";
import { endOfCalgaryDay } from "@/lib/dates";

function enrollment(reqs: Partial<EnrollmentLite["requirements"][number]>[], extra: Partial<EnrollmentLite> = {}): EnrollmentLite {
  return {
    id: "e",
    assigned_at: "2027-01-01T00:00:00Z",
    due_at: null,
    completed_at: null,
    requirements: reqs.map((r, i) => ({ id: `r${i}`, required: true, completed_at: null, last_opened_at: null, position: i, ...r })),
    ...extra,
  };
}

describe("progressOf", () => {
  it("is null with nothing assigned (shown as 'No training assigned')", () => {
    expect(progressOf([])).toEqual({ completed: 0, total: 0, percent: null });
  });
  it("6 of 10 required is 60%", () => {
    const e = enrollment(Array.from({ length: 10 }, (_, i) => ({ completed_at: i < 6 ? "x" : null })));
    expect(progressOf([e])).toEqual({ completed: 6, total: 10, percent: 60 });
  });
  it("floors until complete and ignores optional lessons", () => {
    const e = enrollment([{ completed_at: "x" }, { completed_at: "x" }, {}, { required: false }]);
    expect(progressOf([e]).percent).toBe(66);
  });
});

describe("optional courses and locks", () => {
  it("optional path courses do not count toward progress", () => {
    const req = enrollment([{ completed_at: "x" }, {}]);
    const opt = { ...enrollment([{}, {}, {}]), id: "opt", required: false };
    expect(progressOf([req, opt])).toEqual({ completed: 1, total: 2, percent: 50 });
  });
  it("resume skips locked courses", () => {
    const a = { ...enrollment([{}]), id: "a", assigned_at: "2027-01-01T00:00:00Z" };
    const b = { ...enrollment([{}]), id: "b", assigned_at: "2027-01-02T00:00:00Z" };
    b.requirements[0]!.id = "rb";
    expect(resumeTarget([a, b], new Set(["a"]))).toEqual({ requirementId: "rb", started: false });
  });
});

describe("resumeTarget", () => {
  it("starts at the first unfinished lesson for a new learner", () => {
    expect(resumeTarget([enrollment([{ completed_at: "x" }, {}, {}])])).toEqual({ requirementId: "r1", started: false });
  });
  it("resumes the most recently opened unfinished lesson", () => {
    const e = enrollment([{}, { last_opened_at: "2027-01-02T00:00:00Z" }, { last_opened_at: "2027-01-03T00:00:00Z" }]);
    expect(resumeTarget([e])).toEqual({ requirementId: "r2", started: true });
  });
  it("is null when everything is complete", () => {
    expect(resumeTarget([enrollment([{ completed_at: "x" }])])).toBeNull();
  });
});

describe("due dates", () => {
  it("nextDue ignores completed assignments", () => {
    const a = enrollment([], { due_at: "2027-02-01T00:00:00Z", completed_at: "x" });
    const b = enrollment([], { due_at: "2027-03-01T00:00:00Z" });
    expect(nextDue([a, b])).toBe("2027-03-01T00:00:00Z");
  });
  it("isOverdue only for unfinished work past due", () => {
    expect(isOverdue("2027-01-01T00:00:00Z", null, Date.parse("2027-01-02"))).toBe(true);
    expect(isOverdue("2027-01-01T00:00:00Z", "x", Date.parse("2027-01-02"))).toBe(false);
  });
  it("a picked date means the end of that day in Calgary", () => {
    expect(endOfCalgaryDay("2026-01-15")).toBe("2026-01-16T06:59:59.000Z"); // MST, UTC-7
    expect(endOfCalgaryDay("2026-10-31")).toBe("2026-11-01T05:59:59.000Z"); // MDT, UTC-6
    // Alberta stays on UTC-6 from 1 Nov 2026 (tzdata 2026c), whatever the runtime's ICU says.
    expect(endOfCalgaryDay("2026-11-01")).toBe("2026-11-02T05:59:59.000Z");
    expect(endOfCalgaryDay("2027-01-15")).toBe("2027-01-16T05:59:59.000Z");
    expect(endOfCalgaryDay("2027-07-15")).toBe("2027-07-16T05:59:59.000Z");
  });
});

describe("video links", () => {
  it("allows YouTube and Vimeo only", () => {
    expect(isAllowedVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(true);
    expect(isAllowedVideoUrl("https://youtu.be/dQw4w9WgXcQ")).toBe(true);
    expect(isAllowedVideoUrl("https://vimeo.com/123456789")).toBe(true);
    expect(isAllowedVideoUrl("http://youtube.com/watch?v=dQw4w9WgXcQ")).toBe(false);
    expect(isAllowedVideoUrl("https://evil.example/watch?v=dQw4w9WgXcQ")).toBe(false);
    expect(isAllowedVideoUrl("javascript:alert(1)")).toBe(false);
  });
  it("converts to privacy-friendly embed URLs", () => {
    expect(toEmbedUrl("https://youtu.be/dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(toEmbedUrl("https://vimeo.com/123456789")).toBe("https://player.vimeo.com/video/123456789");
  });
});
