import { describe, expect, it } from "vitest";
import { activityByDay, cohortProgress, dueSoon, hardestQuizzes, needsAttention, statusCounts, weeklyActive, type QuizAttempt } from "@/lib/admin-insights";
import type { ReportRow } from "@/lib/report";

const NOW = Date.parse("2027-03-10T12:00:00Z");
const row = (name: string, extra: Partial<ReportRow> = {}): ReportRow => ({
  membershipId: name, name, email: `${name}@x`, role: "sales", cohort: "Spring", assignedAt: "2027-03-08T00:00:00Z", lastActivity: "2027-03-09T00:00:00Z",
  completed: 1, total: 2, percent: 50, nextBlocker: "—", nextDue: null, overdue: false, pendingReviews: 0, status: "in_progress", ...extra,
});
const attempt = (member: string, passed: boolean, at: string, lesson = "L1"): QuizAttempt => ({
  membership_id: member, requirement_id: `${member}-${lesson}`, passed, submitted_at: at, lesson_id: lesson, lesson, course: "C",
});

describe("needsAttention", () => {
  it("leaves out people who are on track, waiting on us, or done", () => {
    const rows = [row("ok"), row("waiting", { status: "waiting_review", lastActivity: "2027-02-01T00:00:00Z" }), row("done", { status: "cleared", lastActivity: "2027-01-01T00:00:00Z" })];
    expect(needsAttention(rows, [], NOW)).toEqual([]);
  });

  it("lists each person once, most serious first, with every reason", () => {
    const rows = [
      row("new", { status: "unassigned", percent: null, assignedAt: null, lastActivity: null }),
      row("quiet", { lastActivity: "2027-03-01T00:00:00Z" }),
      row("late", { overdue: true, nextDue: "2027-03-07T12:00:00Z", lastActivity: "2027-03-01T00:00:00Z" }),
      row("quiz"),
      row("idle", { status: "not_started", lastActivity: null, assignedAt: "2027-03-01T00:00:00Z" }),
    ];
    const items = needsAttention(rows, [attempt("quiz", false, "2027-03-09T01:00:00Z"), attempt("quiz", false, "2027-03-09T02:00:00Z")], NOW);
    expect(items.map((i) => i.name)).toEqual(["late", "quiz", "idle", "quiet", "new"]);
    expect(items[0]!.reasons.map((r) => r.text)).toEqual(["Overdue by 3 days", "No activity for 9 days"]);
    expect(items[1]!.reasons[0]!.text).toBe("Quiz not passed after 2 tries: L1");
    expect(items[2]!.reasons[0]!.text).toBe("Not started, assigned 9 days ago");
  });

  it("forgets a failed quiz once it is passed", () => {
    expect(needsAttention([row("a")], [attempt("a", false, "2027-03-08T00:00:00Z"), attempt("a", true, "2027-03-09T00:00:00Z")], NOW)).toEqual([]);
  });
});

describe("dashboard summaries", () => {
  it("finds deadlines in the next 7 days, soonest first, without late or cleared people", () => {
    const rows = [
      row("later", { nextDue: "2027-03-30T00:00:00Z" }), row("b", { nextDue: "2027-03-15T00:00:00Z" }), row("a", { nextDue: "2027-03-12T00:00:00Z" }),
      row("late", { nextDue: "2027-03-01T00:00:00Z", overdue: true }), row("c", { nextDue: "2027-03-12T00:00:00Z", status: "cleared" }),
    ];
    expect(dueSoon(rows, 7, NOW).map((r) => r.name)).toEqual(["a", "b"]);
  });

  it("counts people at each stage in journey order", () => {
    const counts = statusCounts([row("a"), row("b"), row("c", { status: "cleared" })]);
    expect(counts[0]!.status).toBe("unassigned");
    expect(counts.find((c) => c.status === "in_progress")!.count).toBe(2);
    expect(counts.at(-1)).toMatchObject({ status: "cleared", count: 1 });
  });

  it("averages cohorts without counting unassigned people, no-cohort last", () => {
    const rows = [row("n", { cohort: null, percent: 10 }), row("a", { percent: 100, status: "cleared" }), row("b", { percent: 45 }), row("c", { percent: null, status: "unassigned" })];
    expect(cohortProgress(rows)).toEqual([
      { cohort: "Spring", people: 3, cleared: 1, average: 72 },
      { cohort: null, people: 1, cleared: 0, average: 10 },
    ]);
  });

  it("ranks quizzes by first-try misses", () => {
    const list = hardestQuizzes([
      attempt("a", true, "2027-03-02T00:00:00Z"), attempt("a", false, "2027-03-01T00:00:00Z"), attempt("b", true, "2027-03-01T00:00:00Z"),
      attempt("a", false, "2027-03-01T00:00:00Z", "L2"), attempt("b", true, "2027-03-01T00:00:00Z", "L3"),
    ]);
    expect(list.map((l) => [l.lesson, l.missed, l.people])).toEqual([["L2", 1, 1], ["L1", 1, 2]]);
  });

  it("counts different people per day and per week", () => {
    const rec = [["a", "2027-03-10"], ["a", "2027-03-09"], ["b", "2027-03-10"], ["c", "2027-03-02"], ["a", "2027-03-03"], ["d", "2027-02-01"]].map(([membership_id, day]) => ({ membership_id: membership_id!, day: day! }));
    const days = activityByDay(rec, "2027-03-10");
    expect(days).toHaveLength(14);
    expect(days.at(-1)).toEqual({ day: "2027-03-10", people: 2 });
    expect(days[0]).toEqual({ day: "2027-02-25", people: 0 });
    expect(weeklyActive(rec, "2027-03-10")).toEqual({ current: 2, previous: 2 });
  });
});
