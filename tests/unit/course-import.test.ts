import { describe, expect, it } from "vitest";
import { zipSync } from "fflate";
import { buildCourseTemplate } from "@/lib/course-template.server";
import { ImportError, parseCourseDocx, tablesToCourse, toReading, type Para, type Table } from "@/lib/course-import";

const P = (text: string, o: Partial<Para> = {}): Para => ({ text, heading: false, bullet: false, ...o });
const row = (label: string, ...values: string[]) => [[P(label)], values.map((v) => P(v))];
const course = (title = "Course"): Table => ({ rows: [[[P("COURSE")]], row("Course title", title), row("Quiz pass mark (%)", "70")] });
const lesson = (rows: [string, ...string[]][] = []): Table => ({
  rows: [row("Lesson title", "Lesson"), row("Reading", "Some text."), ...rows.map(([l, ...v]) => row(l, ...v))],
});
const question = (rows: [string, ...string[]][]): Table => ({ rows: rows.map(([l, ...v]) => row(l, ...v)) });

function problems(fn: () => unknown): string[] {
  try {
    fn();
  } catch (e) {
    if (e instanceof ImportError) return e.problems;
    throw e;
  }
  throw new Error("expected an ImportError");
}

describe("Word course template", () => {
  it("the downloadable example imports as a valid two-lesson course", async () => {
    const c = parseCourseDocx(new Uint8Array(await buildCourseTemplate("example")));
    expect(c.title).toBe("Door-to-door basics");
    expect(c.pass_mark).toBe(80);
    expect(c.lessons).toHaveLength(2);
    const [one, two] = c.lessons;
    expect(one!.fields.body).toContain("## What to look for\n\n- Windows");
    expect(one!.questions).toHaveLength(1);
    expect(one!.questions[0]!.correct_option_id).toBe("b");
    expect(one!.questions[0]!.options.map((o) => o.id)).toEqual(["a", "b", "c"]);
    expect(two!.fields.require_approval).toBe(true);
    expect(two!.fields.rubric).toHaveLength(3);
    expect(two!.questions).toHaveLength(0); // the trailing blank question table is skipped
  });

  it("the blank template reports what is missing", async () => {
    const bytes = new Uint8Array(await buildCourseTemplate("blank"));
    expect(problems(() => parseCourseDocx(bytes))).toEqual(["Course table: fill in the course title.", "Add at least one lesson table."]);
  });

  it("rejects files that are not Word documents", () => {
    expect(problems(() => parseCourseDocx(new TextEncoder().encode("name,title\n1,2")))[0]).toMatch(/isn’t a Word file/);
    const zipWithoutDoc = zipSync({ "hello.txt": new TextEncoder().encode("hi") });
    expect(problems(() => parseCourseDocx(zipWithoutDoc))[0]).toMatch(/isn’t a Word file/);
  });

  it("refuses a document that expands too far (zip bomb)", () => {
    const bomb = zipSync({ "word/document.xml": new Uint8Array(16 * 1024 * 1024) }, { level: 9 });
    expect(bomb.length).toBeLessThan(100_000);
    expect(problems(() => parseCourseDocx(bomb))[0]).toMatch(/too large/);
  });
});

describe("tables to course", () => {
  it("uses the builder's defaults for rows left empty", () => {
    const c = tablesToCourse([course(), lesson()]);
    expect(c.lessons[0]!.fields).toMatchObject({ minutes: 5, required: true, require_ack: true, require_practice: false, require_approval: false, video_url: "" });
    expect(c.pass_mark).toBe(70);
  });

  it("collects every problem with where it is", () => {
    const p = problems(() =>
      tablesToCourse([
        question([["Question", "Too early?"], ["Option A", "x"], ["Option B", "y"], ["Correct option (letter)", "A"]]),
        course(),
        lesson([["Video link", "https://example.com/video"], ["Learner confirms they read it", "maybe"], ["Colour", "pink"]]),
        question([["Question", "Pick one"], ["Option A", "x"], ["Option B", "y"], ["Correct option (letter)", "C"]]),
      ]),
    );
    expect(p).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/comes before any lesson/),
        expect.stringMatching(/Lesson 1 .*Use a YouTube or Vimeo link/),
        expect.stringMatching(/Lesson 1 .*answer Yes or No/),
        expect.stringMatching(/Lesson 1 .*unknown row “Colour”/),
        expect.stringMatching(/question 1: the correct option “C” is empty/),
      ]),
    );
  });

  it("requires a practice prompt when practice is recorded, like the builder", () => {
    expect(problems(() => tablesToCourse([course(), lesson([["Learner records the practice", "Yes"]])]))[0]).toMatch(/practice prompt/);
  });

  it("refuses two courses in one file", () => {
    expect(problems(() => tablesToCourse([course("A"), lesson(), course("B")]))[0]).toMatch(/more than one Course/);
  });
});

describe("reading conversion", () => {
  it("turns Word headings and lists, or typed markers, into the builder format", () => {
    expect(
      toReading([
        P("Intro line."),
        P("Steps", { heading: true }),
        P("First", { bullet: true }),
        P("• Second"),
        P(""),
        P("## Typed heading"),
        P("Closing.\nSecond line."),
      ]),
    ).toBe("Intro line.\n\n## Steps\n\n- First\n- Second\n\n## Typed heading\n\nClosing.\nSecond line.");
  });
});
